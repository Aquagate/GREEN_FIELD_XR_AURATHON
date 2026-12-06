const groups = [
  {type: 'tree', title: '樹種一覧', number: '樹木番号'},
  {type: 'organism', title: '生息・生育を記録した種', number: '観察番号'}
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function summarize(records) {
  const byType = {tree: new Map(), organism: new Map()};
  for (const record of records) {
    const name = record.name?.trim();
    if (!Object.hasOwn(byType, record.type) || !name || !['確認', '候補'].includes(record.identification)) continue;
    const key = name.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
    const names = byType[record.type];
    if (!names.has(key)) names.set(key, {name, confirmed: [], tentative: []});
    const row = names.get(key);
    (record.identification === '確認' ? row.confirmed : row.tentative).push(record);
  }
  return groups.map(group => {
    const rows = [...byType[group.type].values()].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    for (const row of rows) {
      for (const list of [row.confirmed, row.tentative]) {
        list.sort((a, b) => a.id.localeCompare(b.id, 'en', {numeric: true}));
      }
    }
    return {...group, rows};
  });
}

function csvCell(value) {
  const text = String(value);
  const protectedText = /^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + protectedText.replaceAll('"', '""') + '"';
}

function exportList(summary) {
  const rows = [['一覧', '種名', '種名の判定', '確認した記録数', '候補の記録数', '確認した樹木番号・観察番号', '候補の樹木番号・観察番号']];
  for (const group of summary) {
    for (const row of group.rows) {
      rows.push([group.title, row.name, row.confirmed.length ? '確認' : '候補のみ',
        row.confirmed.length, row.tentative.length,
        row.confirmed.map(r => r.id).join(' / '), row.tentative.map(r => r.id).join(' / ')]);
    }
  }
  const csv = '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const link = element('a');
  link.href = url;
  link.download = 'こもれび再生緑地_樹種・生きもの一覧.csv';
  link.hidden = true;
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

function numberCell(list, openRecord) {
  const cell = element('td', 'species-records');
  for (const rec of list) {
    const button = element('button', 'species-id', rec.id);
    button.type = 'button';
    button.setAttribute('aria-label', rec.id + ' の記録を開く');
    button.addEventListener('click', () => openRecord(rec));
    cell.append(button);
  }
  return cell;
}

function groupSection(group, openRecord) {
  const section = element('section', 'species-group');
  const heading = element('header', 'species-group-head');
  const verified = group.rows.filter(row => row.confirmed.length).length;
  heading.append(element('h3', '', group.title),
    element('p', 'species-count', '確認 ' + verified + '種 ／ 候補のみ ' + (group.rows.length - verified) + '種'));
  section.append(heading);
  const scroll = element('div', 'species-table-wrap');
  const table = element('table', 'species-table');
  table.setAttribute('aria-label', group.title);
  const head = table.createTHead().insertRow();
  for (const label of ['種名', '判定', group.number]) {
    const cell = element('th', '', label);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const item of group.rows) {
    let nameCell;
    for (const [status, list] of [['確認', item.confirmed], ['候補', item.tentative]]) {
      if (!list.length) continue;
      const tr = body.insertRow();
      if (!nameCell) {
        nameCell = element('th', 'species-name', item.name);
        nameCell.scope = 'row';
        if (item.confirmed.length && item.tentative.length) nameCell.rowSpan = 2;
        tr.append(nameCell);
      }
      const count = element('td', 'species-state', status + ' ' + list.length + '件');
      tr.append(count, numberCell(list, openRecord));
    }
  }
  if (!group.rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 3;
    cell.className = 'species-empty';
    cell.textContent = '種名と判定を記録すると、ここに表示されます。';
  }
  scroll.append(table);
  section.append(scroll);
  return section;
}

export function renderSpecies(records, openRecord) {
  const summary = summarize(records);
  const section = element('section', 'species-section');
  const details = element('details', 'species-details');
  const title = element('summary', 'species-summary', '樹種・生きもの一覧');
  details.append(title);
  const content = element('div', 'species-content');
  content.append(element('p', 'species-note', '種名を「確認」にした記録がある種を、確認種として数えます。'));
  for (const group of summary) content.append(groupSection(group, openRecord));
  const button = element('button', 'species-export', '種の一覧をCSVで保存');
  button.type = 'button';
  button.addEventListener('click', () => exportList(summary));
  content.append(button);
  details.append(content);
  section.append(details);
  return section;
}
