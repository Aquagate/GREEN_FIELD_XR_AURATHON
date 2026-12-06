import { modules, monitoringSeriesKey } from './coordination-schema.js';
import { gridOf } from './data.js';

const fieldTypes = { tree:'樹木', organism:'生きもの', bench:'ベンチ', fence:'柵', zone:'管理区画', other:'設備' };
const kindOrder = ['plans','meetings','actions','monitoring'];
const periodNames = { current:'今年度', previous:'前年度', custom:'期間を指定', all:'全期間' };
const japaneseNumber = new Intl.NumberFormat('ja-JP', {maximumSignificantDigits: 12});

function todayInJapan() {
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Tokyo', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
}

export function fiscalRange(date, offset = 0) {
  const year = Number(date.slice(0,4)) - (Number(date.slice(5,7)) < 4 ? 1 : 0) + offset;
  return {start:year + '-04-01', end:(year + 1) + '-03-31'};
}

const byDate = (a,b) => String(a.date || '').localeCompare(String(b.date || '')) ||
  String(a.id).localeCompare(String(b.id), 'ja', {numeric:true});

function inRange(item, range) {
  if (!range) return true;
  return Boolean(item.date && item.date >= range.start && item.date <= range.end);
}

function numericReading(row) {
  const text = String(row.value ?? '').trim();
  return text && Number.isFinite(Number(text)) && row.date;
}

export function buildReport(entries, records, range) {
  const fieldIndex = new Map(records.map(r => [r.id,r]));
  const fieldRows = records.filter(r => inRange(r, range)).sort(byDate);
  const groups = Object.fromEntries(kindOrder.map(kind =>
    [kind, entries.filter(row => row.kind === kind && inRange(row, range)).sort(byDate)]));
  const comparisonGroups = new Map();
  for (const row of entries.filter(e => e.kind === 'monitoring' && numericReading(e)).sort(byDate)) {
    const key = monitoringSeriesKey(row,fieldIndex.get(row.recordId)?.type);
    if (!comparisonGroups.has(key)) comparisonGroups.set(key, []);
    comparisonGroups.get(key).push(row);
  }
  const comparisons = [];
  for (const rows of comparisonGroups.values()) {
    const after = rows.filter(r => r.phase === '整備後' && inRange(r, range)).at(-1);
    if (!after) continue;
    const before = rows.filter(r => r.phase === '整備前' && r.date < after.date).at(-1);
    if (before) comparisons.push({before, after});
  }
  const includedIds = new Set(fieldRows.map(r => r.id));
  const referenceIds = new Set([...Object.values(groups).flat(),...comparisons.map(pair => pair.before)]
    .map(entry => entry.recordId).filter(Boolean));
  const citedFields = records.filter(r => referenceIds.has(r.id) && !includedIds.has(r.id)).sort(byDate);
  return {fieldRows, groups, comparisons, citedFields, plans:new Map(entries.filter(e => e.kind === 'plans').map(e => [e.id,e])),
    fieldIndex,
    count:fieldRows.length + Object.values(groups).reduce((sum,items) => sum + items.length, 0)};
}

function elem(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(title) {
  const container = elem('section','gr-section');
  container.append(elem('h3','',title));
  return container;
}

function fieldName(row) {
  return [row.id, row.name || fieldTypes[row.type] || '調査記録'].join('　');
}

function detailsFor(entry, model) {
  const fields = [];
  for (const {key,label} of modules[entry.kind].fields) {
    const value = entry[key];
    if (['title','date'].includes(key) || value == null || value === '') continue;
    if (key === 'recordId') {
      const record = model.fieldIndex.get(value);
      fields.push({label, text:record ? fieldName(record) : value + '（原票なし）', anchor:record ? 'gr-field-' + record.id : ''});
    } else if (key === 'planId') {
      const plan = model.plans.get(value);
      fields.push({label, text:plan ? plan.title + (plan.date ? '（'+plan.date+'）' : '') : value + '（計画の原票なし）',
        anchor:model.groups.plans.some(p => p.id === value) ? 'gr-entry-' + value : ''});
    } else {
      fields.push({label, text:String(value)});
    }
  }
  if (entry.kind === 'monitoring' && entry.snapshotData) {
    fields.push({label:'定点写真', text:snapshotCaption(entry)});
  }
  return fields;
}

function snapshotCaption(row) {
  const date = row.snapshotDate ? '撮影日 ' + row.snapshotDate : '観測日 ' + row.date;
  return [date,row.snapshotName].filter(Boolean).join('　');
}

function visitPhoto(row, phase = '') {
  const figure = elem('figure','gr-proof');
  const img = elem('img');
  img.src = row.snapshotData;
  img.alt = [row.title,phase,'の定点写真'].filter(Boolean).join(' ');
  const caption = [phase,snapshotCaption(row)].filter(Boolean).join('　');
  figure.append(img,elem('figcaption','',caption));
  return figure;
}

function fieldDetails(row) {
  return [
    {label:'分類',text:fieldTypes[row.type]},
    {label:'種名の判定',text:row.identification},
    {label:'位置',text:[...new Set((row.points || []).map(gridOf))].join('・')},
    {label:'観察方法',text:row.observationMethod},
    {label:'メモ',text:row.note},
    {label:'写真',text:(row.photos || []).map(p => p.name).join('、')}
  ].filter(v => v.text);
}

function appendDetails(container, fields) {
  if (!fields.length) return;
  const list = elem('dl','gr-details');
  for (const field of fields) {
    const value = elem('dd');
    if (field.anchor) {
      const link = elem('a','',field.text);
      link.href = '#' + field.anchor;
      link.addEventListener('click', event => {
        // The app uses URL fragments for main views; report anchors stay local.
        event.preventDefault();
        document.getElementById(field.anchor)?.scrollIntoView({block:'start'});
      });
      value.append(link);
    } else value.textContent = field.text;
    list.append(elem('dt','',field.label),value);
  }
  container.append(list);
}

function itemArticle(title, date, anchor, fields) {
  const item = elem('article','gr-item');
  item.id = anchor;
  const head = elem('header');
  head.append(elem('h4','',title), elem('span','gr-date',date || '日付未入力'));
  item.append(head);
  appendDetails(item, fields);
  return item;
}

function comparisonDetails({before,after}, model) {
  const unit = ' ' + after.unit;
  const differenceUnit = after.unit === '%' ? 'ポイント' : unit;
  const difference = Number(after.value) - Number(before.value);
  const fields = [
    {label:'指標・方法', text:after.indicator + ' ／ ' + after.method},
    {label:'整備前', text:before.date + '　' + before.value + unit},
    {label:'整備後', text:after.date + '　' + after.value + unit},
    {label:'観測値の差', text:(difference > 0 ? '+' : '') + japaneseNumber.format(difference) + differenceUnit}
  ];
  const plan = model.plans.get(after.planId);
  if (plan) fields.push({label:'関連する計画',text:plan.title});
  for (const [label, row] of [['整備前',before],['整備後',after]]) {
    if (row.snapshotData) fields.push({label:label+'の写真',text:snapshotCaption(row)});
    if (row.conditions) fields.push({label:label+'の条件',text:row.conditions});
    if (row.recordId) {
      const record = model.fieldIndex.get(row.recordId);
      fields.push({label:label+'の原票',text:record ? fieldName(record) : row.recordId + '（原票なし）',
        anchor:record ? 'gr-field-'+record.id : ''});
    }
  }
  return fields;
}

const comparisonNote = '地点・指標・単位・測り方・関連計画をそろえ、樹木や管理区画を指定した場合は同じ台帳番号の観測を比較します。対象期間内の最新の整備後と、それより前の日付にある直近の整備前を掲載します。天候や季節なども値に影響します。';
function fieldSection(title, rows, photos) {
  const container = section(title);
  for (const row of rows) {
    const article = itemArticle(fieldName(row), row.date, 'gr-field-' + row.id, fieldDetails(row));
    if (photos && row.photos?.length) {
      const figure = elem('figure','gr-proof');
      const first = row.photos[0];
      const image = elem('img');
      image.src = first.dataUrl;
      image.alt = fieldName(row) + 'の記録写真';
      figure.append(image,elem('figcaption','',first.name));
      article.append(figure);
    }
    container.append(article);
  }
  return container;
}

// Text supplied by users should remain plain text when the file opens in a Markdown editor.
function mdText(value) {
  return String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replace(/([\\`*_{}\[\]()#+!~|=\-])/g,'\\$1').replace(/\r?\n/g,' ');
}

function downloadMarkdown(model, period) {
  const lines = ['# こもれび再生緑地（公開デモ）　活動報告書', '', '対象期間　' + period,'', 'Webプロトタイプ（XR未実装）。初期記録は架空のサンプルです。',''];
  function heading(title) { lines.push('## ' + title,''); }
  function item(title, date, fields) {
    lines.push('### ' + mdText(title), '', '記録日　' + mdText(date || '未入力'), '');
    for (const {label,text} of fields) lines.push('- '+mdText(label)+'　'+mdText(text));
    lines.push('');
  }
  heading('記録数');
  lines.push('- 現地調査　' + model.fieldRows.length + '件');
  for (const kind of kindOrder) lines.push('- '+modules[kind].label+'　'+model.groups[kind].length+'件');
  lines.push('');
  for (const kind of kindOrder) {
    if (!model.groups[kind].length) continue;
    heading(modules[kind].label);
    for (const row of model.groups[kind]) item(row.title,row.date,detailsFor(row,model));
  }
  if (model.comparisons.length) {
    heading('整備前後の観測値');
    lines.push(comparisonNote,'');
    for (const pair of model.comparisons) item(pair.after.title,pair.after.date,comparisonDetails(pair,model));
  }
  for (const [label,rows] of [['現地調査の原票',model.fieldRows],['期間外の関連原票',model.citedFields]]) {
    if (rows.length) heading(label);
    for (const row of rows) item(fieldName(row),row.date,fieldDetails(row));
  }
  const url = URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/markdown;charset=utf-8'}));
  const link = elem('a');
  link.href = url;
  link.download = 'こもれび再生緑地（公開デモ）_活動報告_'+period.replaceAll(' 〜 ','_')+'.md';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

export function createReport({root,getEntries,getRecords}) {
  const today = todayInJapan();
  let mode = 'all';
  let custom = fiscalRange(today);
  let photos = false;
  function activeRange() {
    if (mode === 'all') return null;
    if (mode === 'custom') return custom;
    return fiscalRange(today,mode === 'previous' ? -1 : 0);
  }

  const header = elem('div','gr-heading');
  header.append(elem('h2','','活動報告書'));
  const controls = elem('div','gr-controls');
  const periodLabel = elem('label','gr-control','対象期間');
  const select = elem('select');
  for (const [value,label] of Object.entries(periodNames)) {
    const option = elem('option','',label);
    option.value = value;
    select.append(option);
  }
  select.value = mode;
  periodLabel.append(select);
  const dates = elem('div','gr-dates');
  const dateInputs = {};
  for (const [key,title] of [['start','開始日'],['end','終了日']]) {
    const label = elem('label','gr-control',title);
    const input = elem('input');
    input.type = 'date';
    input.value = custom[key];
    input.addEventListener('change',() => { custom = {...custom,[key]:input.value}; render(); });
    label.append(input);
    dates.append(label);
    dateInputs[key] = input;
  }
  const photoLabel = elem('label','gr-photo-option');
  const checkbox = elem('input');
  checkbox.type = 'checkbox';
  checkbox.addEventListener('change',() => { photos = checkbox.checked; render(); });
  photoLabel.append(checkbox, document.createTextNode('報告書に写真を掲載'));
  const buttons = elem('div','gr-buttons');
  const print = elem('button','primary','印刷・PDF保存');
  const markdown = elem('button','soft','本文をMarkdown保存');
  buttons.append(print,markdown);
  controls.append(periodLabel,dates,photoLabel,buttons);
  const sheet = elem('div','gr-sheet');
  header.append(controls);
  root.replaceChildren(header,sheet);
  select.addEventListener('change',() => { mode = select.value; render(); });
  const startPrint = () => {
    if (!root.hidden) document.body.classList.add('gr-printing');
  };
  window.addEventListener('beforeprint',startPrint);
  window.addEventListener('afterprint',() => document.body.classList.remove('gr-printing'));
  print.addEventListener('click',() => { startPrint(); window.print(); });
  markdown.addEventListener('click',() => {
    const range = activeRange();
    downloadMarkdown(buildReport(getEntries(),getRecords(),range),range ? range.start+' 〜 '+range.end : '全期間');
  });

  function render() {
    const range = activeRange();
    dates.hidden = mode !== 'custom';
    dateInputs.start.max = dateInputs.end.value;
    dateInputs.end.min = dateInputs.start.value;
    sheet.replaceChildren();
    const valid = !range || (range.start && range.end && range.start <= range.end);
    if (!valid) {
      const error = elem('p','gr-message','開始日と終了日を、日付の順に指定してください。');
      error.setAttribute('role','alert');
      sheet.append(error);
      print.disabled = markdown.disabled = true;
      return;
    }
    const model = buildReport(getEntries(),getRecords(),range);
    const period = range ? range.start+' 〜 '+range.end : '全期間';
    print.disabled = markdown.disabled = !model.count;
    const intro = elem('div','gr-intro');
    intro.append(elem('span','gr-print-title','こもれび再生緑地（公開デモ）　活動報告書'),elem('p','gr-period','対象期間　' + period));
    sheet.append(intro);
    const metrics = elem('dl','gr-metrics');
    for (const [label, count] of [['現地調査',model.fieldRows.length],...kindOrder.map(k => [modules[k].label,model.groups[k].length])]) {
      const block = elem('div');
      block.append(elem('dt','',label),elem('dd','',count+' 件'));
      metrics.append(block);
    }
    sheet.append(metrics);
    if (!model.count) {
      sheet.append(elem('p','gr-message','対象期間の記録はまだありません。記録を追加するか、対象期間を変更してください。'));
      return;
    }
    for (const kind of kindOrder) {
      if (!model.groups[kind].length) continue;
      const container = section(modules[kind].label);
      for (const entry of model.groups[kind]) {
        const article = itemArticle(entry.title,entry.date,'gr-entry-'+entry.id,detailsFor(entry,model));
        if (photos && kind === 'monitoring' && entry.snapshotData) article.append(visitPhoto(entry));
        container.append(article);
      }
      sheet.append(container);
    }
    if (model.groups.monitoring.length) {
      const container = section('整備前後の観測値');
      if (model.comparisons.length) {
        container.append(elem('p','gr-note',comparisonNote));
        for (const pair of model.comparisons) {
          const article = elem('article','gr-item');
          article.append(elem('h4','',pair.after.title));
          appendDetails(article,comparisonDetails(pair,model));
          if (photos && (pair.before.snapshotData || pair.after.snapshotData)) {
            const strip = elem('div','gr-photo-pair');
            if (pair.before.snapshotData) strip.append(visitPhoto(pair.before,'整備前'));
            if (pair.after.snapshotData) strip.append(visitPhoto(pair.after,'整備後'));
            article.append(strip);
          }
          container.append(article);
        }
      } else container.append(elem('p','gr-note','同じ地点・指標・単位・測り方・関連計画で、別の日に記録した整備前と整備後の組み合わせはまだありません。'));
      sheet.append(container);
    }
    if (model.fieldRows.length) sheet.append(fieldSection('現地調査の原票',model.fieldRows,photos));
    if (model.citedFields.length) sheet.append(fieldSection('期間外の関連原票',model.citedFields,photos));
  }

  return {render};
}
