import {modules, monitoringSeriesKey} from './coordination-schema.js';
import {preparePhoto} from './editor.js';

const icons = {
  plans: 'M5 20V4h10l4 4v12z M14 4v5h5 M8 13h8 M8 16h6',
  meetings: 'M3 4h14v9H9l-4 3v-3H3z M10 16h5l4 3v-3h2V9h-2',
  actions: 'M5 5h14v15H5z M9 5V3h6v2 M8 11l1.5 1.5L13 9 M8 16h8',
  monitoring: 'M3 18h18 M4 15l5-5 4 3 6-8 M15 5h4v4',
  reports: 'M5 3h10l4 4v14H5z M15 3v5h4 M8 16v-3 M11 16v-6 M14 16v-4',
  settings: 'M4 7h9m4 0h3M4 17h3m4 0h9 M13 4v6 M8 14v6',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12m0-12L6 18'
};
const fieldTypes = {tree: '樹木', organism: '生きもの', bench: 'ベンチ', fence: '柵', zone: '管理区画', other: '設備'};
const byNewest = (a, b) => b.date.localeCompare(a.date) ||
  String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id));
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function glyph(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', icons[name]);
  svg.append(path);
  return svg;
}
function button(label, css, action, iconName) {
  const btn = el('button', css);
  btn.type = 'button';
  if (iconName) btn.append(glyph(iconName));
  btn.append(document.createTextNode(label));
  btn.addEventListener('click', action);
  return btn;
}
function localToday() {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
function dateLabel(date) { return (date || '').replaceAll('-', '/'); }
function fieldLabel(record) {
  return [record.id, record.name || fieldTypes[record.type], record.photos?.length ? '写真' + record.photos.length + '枚' : ''].filter(Boolean).join('　');
}
function option(select, value, text) {
  const opt = el('option', '', text);
  opt.value = value;
  select.append(opt);
}

export function createCoordination({root, getEntries, getRecords, getFeatures, onSave, onDelete, onReport, onSettings, onOpenRecord}) {
  let selected = '';
  let phrase = '';
  let currentList;
  let message = '';
  const opened = new Set();
  root.classList.add('coord-workbench');

  function enabledKeys() {
    return Object.keys(modules).filter(key => getFeatures()[key]);
  }
  function setSection(key) {
    if (!enabledKeys().includes(key)) return;
    selected = key;
    phrase = '';
    message = '';
    render();
  }
  function goToEntry(id) {
    const entry = getEntries().find(item => item.id === id);
    if (!entry || !getFeatures()[entry.kind]) return;
    opened.add(id);
    setSection(entry.kind);
    const target = Array.from(currentList.querySelectorAll('details[data-entry]')).find(row => row.dataset.entry === id);
    target?.querySelector('summary')?.focus();
  }
  function relatedRecord(entry) {
    return getRecords().find(record => record.id === entry.recordId);
  }
  function relatedPlan(entry) {
    return getEntries().find(item => item.id === entry.planId && item.kind === 'plans');
  }
  function drawField(dl, label, value) {
    const pair = el('div', 'co-fact');
    pair.append(el('dt', '', label));
    const body = el('dd');
    if (typeof value === 'string') body.textContent = value;
    else body.append(value);
    pair.append(body);
    dl.append(pair);
  }

  function addEntry(row, repeat = false) {
    const kind = row.kind;
    const spec = modules[kind];
    const editing = Boolean(row.id);
    const dialog = el('dialog', 'co-editor');
    dialog.setAttribute('aria-labelledby', 'co-editor-title');
    const form = el('form', 'co-form');
    const head = el('header', 'co-form-head');
    const name = el('h2', '', editing ? spec.singular + 'を編集' : repeat ? '同じ条件で観測を追加' : spec.add);
    name.id = 'co-editor-title';
    const dismiss = button('閉じる', 'co-close', cancelForm, 'close');
    head.append(name, dismiss);
    const body = el('div', 'co-form-body');
    const primary = el('div', 'co-fields');
    const advanced = el('details', 'co-advanced');
    advanced.append(el('summary', '', '関連する記録・詳細項目'));
    const extra = el('div', 'co-fields');
    advanced.append(extra);
    const fields = new Map();
    let dirty = false;
    let busy = false;

    for (const field of spec.fields) {
      const wrapper = el('label', 'co-field');
      const text = el('span', 'co-field-name', field.label);
      if (field.required) text.append(el('small', '', '必須'));
      wrapper.append(text);
      let control;
      if (field.type === 'textarea') {
        control = el('textarea');
        control.rows = 2;
      } else if (['select', 'record', 'plan'].includes(field.type)) {
        control = el('select');
        if (field.type === 'select') {
          for (const value of field.options) option(control, value, value);
        } else {
          option(control, '', '指定しない');
          const choices = field.type === 'record' ?
            getRecords().map(record => [record.id, fieldLabel(record)]) :
            getEntries().filter(item => item.kind === 'plans').sort(byNewest).map(item => [item.id, item.title]);
          for (const [id, label] of choices) option(control, id, label);
          if (row[field.key] && !choices.some(([id]) => id === row[field.key])) {
            option(control, row[field.key], '参照元がありません（' + row[field.key] + '）');
          }
        }
      } else {
        control = el('input');
        control.type = field.type || 'text';
        if (field.type === 'number') {
          control.step = 'any';
          control.inputMode = 'decimal';
        }
      }
      if (field.placeholder) control.placeholder = field.placeholder;
      control.name = field.key;
      control.required = Boolean(field.required);
      if (row[field.key] != null) control.value = row[field.key];
      else if (field.key === 'date') control.value = localToday();
      fields.set(field.key, control);
      wrapper.append(control);
      if (field.extra) extra.append(wrapper);
      else primary.append(wrapper);
    }
    if (row.planId || row.recordId) advanced.open = true;
    body.append(primary, advanced);
    const foot = el('footer', 'co-form-foot');
    const error = el('p', 'co-form-error');
    error.setAttribute('role', 'alert');
    const save = el('button', 'primary', '保存する');
    save.type = 'submit';
    let snapshot = {snapshotName:row.snapshotName || '', snapshotData:row.snapshotData || '', snapshotDate:row.snapshotDate || ''};
    if (kind === 'monitoring') {
      const block = el('fieldset', 'co-snapshot');
      block.append(el('legend', '', 'この日の定点写真'));
      const preview = el('div', 'co-snapshot-preview');
      const controls = el('div', 'co-snapshot-controls');
      const status = el('p','co-snapshot-status');
      status.setAttribute('role','status');
      const photoDate = el('label','co-field','撮影日（任意）');
      const dateInput = el('input');
      dateInput.type = 'date';
      dateInput.name = 'snapshotDate';
      dateInput.addEventListener('change', () => {snapshot.snapshotDate = dateInput.value; dirty = true;});
      photoDate.append(dateInput);
      const remove = button('写真を外す', 'co-remove', () => {
        if (busy) return;
        snapshot = {snapshotName:'',snapshotData:'',snapshotDate:''};
        status.textContent = '';
        dirty = true;
        renderSnapshot();
      });
      const pickers = [];
      function renderSnapshot() {
        preview.replaceChildren();
        const attached = Boolean(snapshot.snapshotData);
        if (attached) {
          const image = el('img');
          image.src = snapshot.snapshotData;
          image.alt = '今回の定点写真';
          preview.append(image, el('small','',snapshot.snapshotName));
        }
        preview.hidden = photoDate.hidden = remove.hidden = !attached;
        dateInput.value = snapshot.snapshotDate;
      }
      for (const [caption,camera] of [['撮影する',true],['写真を選ぶ',false]]) {
        const picker = el('label','soft co-snapshot-picker',caption);
        const input = el('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.setAttribute('aria-label',camera ? '定点写真を撮影' : '定点写真を選択');
        if (camera) input.setAttribute('capture','environment');
        input.addEventListener('change',async () => {
          const file = input.files?.[0];
          input.value = '';
          if (!file || busy) return;
          busy = true;
          save.disabled = dismiss.disabled = remove.disabled = true;
          for (const other of pickers) other.disabled = true;
          status.textContent = '写真を準備しています…';
          try {
            let photo = await preparePhoto(file,1600,0.82);
            const maxDataLength = 2 * 1024 * 1024;
            if (photo.dataUrl.length > maxDataLength) photo = await preparePhoto(file,1080,0.72);
            if (photo.dataUrl.length > maxDataLength) throw new Error('画像を小さくしてから追加してください。');
            snapshot = {snapshotName:photo.name,snapshotData:photo.dataUrl,snapshotDate:camera ? localToday() : ''};
            dirty = true;
            renderSnapshot();
            status.textContent = '';
          } catch (problem) {
            status.textContent = problem.message || '写真を読み込めませんでした。';
          } finally {
            busy = false;
            save.disabled = dismiss.disabled = remove.disabled = false;
            for (const other of pickers) other.disabled = false;
          }
        });
        pickers.push(input);
        picker.append(input);
        controls.append(picker);
      }
      controls.append(remove);
      renderSnapshot();
      block.append(preview,controls,photoDate,status);
      primary.after(block);
    }
    foot.append(error, save);
    form.append(head, body, foot);
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();

    function cancelForm() {
      if (busy) return;
      if (!dirty || window.confirm('入力した変更を破棄しますか？')) dialog.close();
    }
    dialog.addEventListener('close', () => dialog.remove(), {once: true});
    dialog.addEventListener('cancel', event => { event.preventDefault(); cancelForm(); });
    form.addEventListener('input', () => { dirty = true; error.textContent = ''; });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      const entry = {...row};
      if (kind === 'monitoring') Object.assign(entry,snapshot);
      for (const [key, control] of fields) {
        const value = control.value.trim();
        if (control.required && !value) {
          control.focus();
          error.textContent = '必須の項目を入力してください。';
          return;
        }
        entry[key] = value;
      }
      busy = true;
      save.disabled = true;
      dismiss.disabled = true;
      try {
        await onSave(entry);
        dialog.close();
        message = '「' + entry.title + '」を保存しました。';
        phrase = '';
        render();
        root.querySelector('.co-add')?.focus({preventScroll: true});
      } catch (problem) {
        busy = false;
        save.disabled = false;
        dismiss.disabled = false;
        error.textContent = problem.message || '記録を保存できませんでした。';
      }
    });
  }

  function showPhotos(container, record) {
    if (!record?.photos?.length) return;
    const photos = el('details', 'co-photos');
    photos.append(el('summary', '', '調査記録の写真（' + record.photos.length + '枚）'));
    photos.addEventListener('toggle', () => {
      if (!photos.open || photos.querySelector('figure')) return;
      const strip = el('div', 'co-photo-strip');
      for (const photo of record.photos) {
        const figure = el('figure');
        const image = el('img');
        image.loading = 'lazy';
        image.alt = photo.name || '調査写真';
        image.src = photo.dataUrl;
        figure.append(image, el('figcaption', '', photo.name || '調査写真'));
        strip.append(figure);
      }
      photos.append(strip);
    });
    container.append(photos);
  }
  function showDetails(details, entry) {
    const content = el('div', 'co-detail');
    const facts = el('dl', 'co-facts');
    for (const field of modules[entry.kind].fields) {
      if (['title', 'date', 'recordId', 'planId'].includes(field.key) || !entry[field.key]) continue;
      drawField(facts, field.label, entry[field.key]);
    }
    if (entry.planId) {
      const target = relatedPlan(entry);
      const value = target && getFeatures().plans ?
        button(target.title, 'co-inline', () => goToEntry(target.id)) :
        target?.title || '参照元がありません（' + entry.planId + '）';
      drawField(facts, '関連する再生計画', value);
    }
    const record = relatedRecord(entry);
    if (entry.recordId) {
      const value = record && onOpenRecord ?
        button(fieldLabel(record), 'co-inline', () => onOpenRecord(record)) :
        record ? fieldLabel(record) : '参照元がありません（' + entry.recordId + '）';
      drawField(facts, '関連する調査記録', value);
    }
    content.append(facts);
    if (entry.kind === 'monitoring' && entry.snapshotData) {
      const figure = el('figure','co-visit-photo');
      const image = el('img');
      image.loading = 'lazy';
      image.src = entry.snapshotData;
      image.alt = entry.title + 'の定点写真';
      const date = entry.snapshotDate ? '撮影日 ' + dateLabel(entry.snapshotDate) : '観測日 ' + dateLabel(entry.date);
      figure.append(image,el('figcaption','',date + '　' + (entry.snapshotName || '')));
      content.append(figure);
    }
    showPhotos(content, record);

    if (entry.kind === 'plans') {
      const related = getEntries().filter(item => item.planId === entry.id && getFeatures()[item.kind]).sort(byNewest);
      if (related.length) {
        const list = el('details', 'co-related');
        list.append(el('summary', '', 'この計画に関連する記録（' + related.length + '件）'));
        for (const item of related) list.append(button(dateLabel(item.date) + '　' + modules[item.kind].label + '　' + item.title,
          'co-inline', () => goToEntry(item.id)));
        content.append(list);
      }
    }

    const operations = el('div', 'co-operations');
    operations.append(button('編集', 'soft', () => addEntry(entry)));
    if (entry.kind === 'plans') {
      const destinations = {meetings: '協議を記録', actions: '作業を記録', monitoring: '観測を記録'};
      for (const [key, caption] of Object.entries(destinations)) {
        if (!getFeatures()[key]) continue;
        operations.append(button(caption, 'soft', () => {
          setSection(key);
          const draft = {kind: key, planId: entry.id, recordId: entry.recordId || ''};
          if (key === 'monitoring' && entry.indicator) draft.indicator = entry.indicator;
          addEntry(draft);
        }));
      }
    }
    const remove = button('削除', 'co-remove', async () => {
      if (entry.kind === 'plans' && getEntries().some(item => item.planId === entry.id)) {
        message = 'この計画を参照する記録があります。関連する記録で計画の紐づけを外してから削除してください。';
        render();
        return;
      }
      if (!window.confirm('「' + entry.title + '」を削除しますか？')) return;
      remove.disabled = true;
      try {
        await onDelete(entry);
        opened.delete(entry.id);
        message = '「' + entry.title + '」を削除しました。';
      } catch (problem) {
        message = problem.message || '削除できませんでした。';
      }
      render();
    });
    operations.append(remove);
    content.append(operations);
    details.append(content);
  }

  function entryRow(entry) {
    const details = el('details', 'co-entry');
    details.dataset.entry = entry.id;
    const summary = el('summary', 'co-entry-line');
    const title = el('strong', 'co-entry-title', entry.kind === 'monitoring' ?
      entry.value + ' ' + entry.unit : entry.title);
    summary.append(el('time', 'co-date', dateLabel(entry.date)), title);
    const status = entry.status || entry.phase;
    if (status) summary.append(el('span', 'co-status', status));
    details.append(summary);
    function fill() {
      if (details.open) {
        opened.add(entry.id);
        if (!details.querySelector('.co-detail')) showDetails(details, entry);
      } else opened.delete(entry.id);
    }
    if (opened.has(entry.id)) {
      details.open = true;
      fill();
    }
    details.addEventListener('toggle', fill);
    return details;
  }
  function followUp(latest) {
    const draft = {kind: 'monitoring'};
    for (const field of ['title', 'indicator', 'unit', 'method', 'planId', 'recordId', 'observer', 'phase']) draft[field] = latest[field];
    addEntry(draft, true);
  }
  function drawSeries(group) {
    const latest = group[0];
    const section = el('section', 'co-series');
    const head = el('header', 'co-series-head');
    const title = el('div');
    title.append(el('h4', '', latest.title + ' ／ ' + latest.indicator), el('p', 'co-series-method',
      [relatedPlan(latest)?.title, latest.method, '単位 ' + latest.unit].filter(Boolean).join('　·　')));
    head.append(title, button('同じ条件で観測', 'soft', () => followUp(latest), 'plus'));
    section.append(head);
    const previous = group.find(row => row.date < latest.date);
    if (previous) {
      const difference = Number(latest.value) - Number(previous.value);
      const number = n => Number(n.toPrecision(12)).toLocaleString('ja-JP', {maximumSignificantDigits: 12});
      if (Number.isFinite(difference)) {
        const delta = difference > 0 ? '+' + number(difference) : number(difference);
        section.append(el('p', 'co-change', '前回比 ' + delta + ' ' + latest.unit + '　（' +
          dateLabel(previous.date) + ' ' + previous.value + ' から ' + dateLabel(latest.date) + ' ' + latest.value + '）'));
      }
    }
    for (const entry of group) section.append(entryRow(entry));
    return section;
  }
  function renderList() {
    if (!currentList || !selected) return;
    const entries = getEntries().filter(item => item.kind === selected).sort(byNewest);
    const normalize = text => String(text).normalize('NFKC').toLowerCase();
    const query = normalize(phrase.trim());
    const matches = item => [...modules[selected].fields.map(field => item[field.key] || ''), relatedPlan(item)?.title || '',
      relatedRecord(item)?.name || ''].some(value => normalize(value).includes(query));
    currentList.replaceChildren();
    if (!entries.length) {
      const empty = el('div', 'co-empty');
      empty.append(glyph(selected), el('p', '', modules[selected].empty));
      currentList.append(empty);
      return;
    }
    if (selected === 'monitoring') {
      const groups = new Map();
      for (const row of entries) {
        const key = monitoringSeriesKey(row,relatedRecord(row)?.type);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      for (const group of groups.values()) {
        if (group.some(matches)) currentList.append(drawSeries(group));
      }
    } else {
      for (const entry of entries.filter(matches)) currentList.append(entryRow(entry));
    }
    if (!currentList.childElementCount) currentList.append(el('p', 'co-empty', '検索条件に合う記録はありません。'));
  }
  function render() {
    const features = getFeatures();
    const keys = enabledKeys();
    if (!keys.includes(selected)) { selected = keys[0] || ''; phrase = ''; }
    root.replaceChildren();
    const shell = el('div', 'co-layout');
    const navigation = el('aside', 'co-nav');
    navigation.append(el('h2', '', '緑地コーディネート'));
    const nav = el('nav', 'co-nav-list');
    nav.setAttribute('aria-label', 'コーディネート機能');
    for (const key of keys) {
      const btn = button(modules[key].label, 'co-nav-btn', () => setSection(key), key);
      if (key === selected) btn.setAttribute('aria-current', 'page');
      nav.append(btn);
    }
    if (features.reports) nav.append(button('活動報告', 'co-nav-btn', onReport, 'reports'));
    navigation.append(nav, button('表示する機能を選ぶ', 'co-settings', onSettings, 'settings'));
    const main = el('section', 'co-panel');
    shell.append(navigation, main);
    root.append(shell);
    if (!selected) {
      main.append(el('p', 'co-empty', features.reports ? '活動報告を開くと、指定した期間の記録をまとめられます。' :
        '使いたい機能を設定から選んでください。'));
      return;
    }

    const spec = modules[selected];
    const count = getEntries().filter(row => row.kind === selected).length;
    const head = el('header', 'co-panel-head');
    const heading = el('h3', '', spec.label);
    heading.append(el('small', '', count + '件'));
    const add = button(spec.add, 'primary co-add', () => addEntry({kind: selected}), 'plus');
    head.append(heading, add);
    main.append(head);
    if (count) {
      const search = el('input', 'co-search');
      search.type = 'search';
      search.placeholder = '名称・担当・内容で検索';
      search.setAttribute('aria-label', spec.label + 'を検索');
      search.value = phrase;
      search.oninput = () => { phrase = search.value; renderList(); };
      main.append(search);
    }
    const feedback = el('p', 'co-notice', message);
    feedback.setAttribute('role', 'status');
    main.append(feedback);
    currentList = el('div', 'co-list');
    main.append(currentList);
    renderList();
  }
  return {render, setSection};
}
