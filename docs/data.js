import {modules} from './coordination-schema.js';
import {features, featureDefaults} from './features.js';
import {createDemoData, DEMO_SITE_NAME, DEMO_FORMAT, DEMO_NOTICE, LOCAL_EXPORT_FORMAT, LOCAL_COORDINATE_SYSTEM} from './demo-data.js';

const DB_NAME = DEMO_FORMAT;
const DB_VERSION = 1;
const BACKUP_FORMAT = DEMO_FORMAT;
const STORE_NAMES = ['records','counters','entries','features','meta'];
const SEED_MARKER = 'demo-initialized';
const PREFIX = { tree: 'T', organism: 'O', bench: 'F', fence: 'F', other: 'F', zone: 'Z' };
const TYPES = { tree: '樹木', organism: '生きもの', bench: 'ベンチ', fence: '柵', other: 'その他の設備', zone: '管理区画（協議用）' };
const PREFIXES = ['T', 'O', 'F', 'Z'];
let opening;

function openDatabase() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error('このブラウザでは端末への記録を保存できません。'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new Error('手帖を更新するため、先に開いていた緑地手帖のタブを閉じ、この画面を読み込み直してください。'));
      };
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const [name, keyPath] of [['records','id'], ['counters','prefix'], ['entries','id'], ['features','key'], ['meta','key']]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, {keyPath});
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); opening = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { opening = undefined; throw error; });
  }
  return opening;
}

function getResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(stores, mode, work) {
  const db = await openDatabase();
  const tx = db.transaction(stores, mode);
  const finished = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('保存処理を完了できませんでした。'));
  });
  finished.catch(() => {});
  try {
    const result = await work(tx);
    await finished;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* The database may already have aborted. */ }
    await finished.catch(() => {});
    if (error?.name === 'QuotaExceededError') {
      throw new Error('端末の保存容量が不足しています。写真の枚数を減らすか、空き容量を確保してください。');
    }
    throw error;
  }
}

function validText(value) { return typeof value === 'string'; }
function isPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}
function polygonAreaTwice(points) {
  return points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
}

function intersects(a, b, c, d) {
  const side = (p, q, r) => {
    const cross = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    return Math.abs(cross) < 1e-12 ? 0 : Math.sign(cross);
  };
  const onSegment = (p, q, r) => r.x >= Math.min(p.x, q.x) && r.x <= Math.max(p.x, q.x) &&
    r.y >= Math.min(p.y, q.y) && r.y <= Math.max(p.y, q.y);
  const abC = side(a,b,c), abD = side(a,b,d), cdA = side(c,d,a), cdB = side(c,d,b);
  return (abC * abD < 0 && cdA * cdB < 0) ||
    (!abC && onSegment(a,b,c)) || (!abD && onSegment(a,b,d)) ||
    (!cdA && onSegment(c,d,a)) || (!cdB && onSegment(c,d,b));
}

// Store each vertex once. The renderer closes the ring; local JSON marks it closed.
export function isValidZone(points) {
  if (!Array.isArray(points) || points.length < 3 || !points.every(isPoint)) return false;
  if (new Set(points.map(p => p.x + ',' + p.y)).size !== points.length || Math.abs(polygonAreaTwice(points)) < 1e-10) return false;
  for (let i = 0; i < points.length; i++) {
    const end = (i + 1) % points.length;
    for (let j = i + 2; j < points.length; j++) {
      const otherEnd = (j + 1) % points.length;
      if (otherEnd !== i && intersects(points[i], points[end], points[j], points[otherEnd])) return false;
    }
  }
  return true;
}

function validatePhoto(photo) {
  if (!photo || !validText(photo.name) || !validText(photo.dataUrl)) return false;
  const comma = photo.dataUrl.indexOf(',');
  if (comma < 0) return false;
  const header = photo.dataUrl.slice(0, comma);
  if (!/^data:image\/(jpeg|jpg|png|webp|gif|avif|heic|heif|bmp|tiff);base64$/i.test(header)) return false;
  const body = photo.dataUrl.slice(comma + 1);
  return body.length > 0 && body.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(body);
}
function numberOf(id, prefix) {
  if (typeof id !== 'string' || !/^[TOFZ][0-9]{3,}$/.test(id) || id[0] !== prefix) return 0;
  const number = Number(id.slice(1));
  return Number.isSafeInteger(number) && number > 0 && id === prefix + String(number).padStart(3,'0') ? number : 0;
}
function validateRecord(record, requireId) {
  if (!record || typeof record !== 'object' || !Object.hasOwn(PREFIX, record.type)) {
    throw new Error('記録の分類を読み取れません。');
  }
  if ((requireId || record.id) && !numberOf(record.id, PREFIX[record.type])) {
    throw new Error('記録番号と分類が一致していません。');
  }
  if (record.fictional != null && record.fictional !== true) throw new Error('このデモでは架空のサンプル記録を扱います。');
  if (!Array.isArray(record.points) || !record.points.every(isPoint) ||
      (!['fence','zone'].includes(record.type) && record.points.length > 1)) {
    throw new Error('位置のデータを読み取れません。');
  }
  if (record.type === 'zone' && !isValidZone(record.points)) {
    throw new Error('区画の外周を順番に、重なり合わない3点以上で囲んでください。');
  }
  if (!Array.isArray(record.photos) || !record.photos.every(validatePhoto)) {
    throw new Error('写真のデータを読み取れません。');
  }
  for (const key of ['name','note','date','positionStatus','identification','direction','observationMethod']) {
    if (record[key] != null && !validText(record[key])) throw new Error('記録の項目を読み取れません。');
  }
}
function validCounter(value) { return Number.isSafeInteger(value) && value >= 0; }

function seedDatabase(tx) {
  const snapshot = createDemoData();
  for (const row of snapshot.records) tx.objectStore('records').put(row);
  for (const row of snapshot.entries) tx.objectStore('entries').put(row);
  for (const [prefix,value] of Object.entries(snapshot.counters)) tx.objectStore('counters').put({prefix,value});
  for (const [key,value] of Object.entries(snapshot.features)) tx.objectStore('features').put({key,value});
  tx.objectStore('meta').put({key:SEED_MARKER, value:true});
  return {seeded:true, records:snapshot.records.length, entries:snapshot.entries.length};
}

export function ensureDemoData() {
  return transaction(STORE_NAMES, 'readwrite', async tx => {
    const meta = tx.objectStore('meta');
    if (await getResult(meta.get(SEED_MARKER))) return {seeded:false};
    const counts = await Promise.all(STORE_NAMES.filter(name => name !== 'meta')
      .map(name => getResult(tx.objectStore(name).count())));
    // Existing edits (even a deliberately emptied ledger) must not be replaced on a return visit.
    if (counts.some(count => count > 0)) {
      meta.put({key:SEED_MARKER, value:true});
      return {seeded:false};
    }
    return seedDatabase(tx);
  });
}

export function resetDemoData() {
  return transaction(STORE_NAMES, 'readwrite', tx => {
    for (const name of STORE_NAMES) tx.objectStore(name).clear();
    return seedDatabase(tx);
  });
}

export async function listRecords() {
  const records = await transaction(['records'], 'readonly', tx => getResult(tx.objectStore('records').getAll()));
  return records.sort((a,b) => String(b.updatedAt || b.date || '').localeCompare(String(a.updatedAt || a.date || '')) ||
    a.id.localeCompare(b.id, 'en', { numeric:true }));
}

export function saveRecord(record) {
  return transaction(['records','counters'], 'readwrite', async tx => {
    const items = tx.objectStore('records');
    const counters = tx.objectStore('counters');
    validateRecord(record, false);
    const now = new Date().toISOString();
    const prefix = PREFIX[record.type];
    if (!record.id) {
      const previous = await getResult(counters.get(prefix));
      const next = (previous?.value || 0) + 1;
      if (!Number.isSafeInteger(next)) throw new Error('新しい記録番号を発行できません。');
      const saved = { ...record, fictional:true, id:prefix + String(next).padStart(3,'0'), createdAt:now, updatedAt:now, revision:1 };
      counters.put({prefix, value:next});
      await getResult(items.add(saved));
      return saved;
    }
    const prior = await getResult(items.get(record.id));
    if (!prior) throw new Error('この記録は削除されています。一覧を開き直してください。');
    if ((record.revision != null && record.revision !== prior.revision) ||
        (record.createdAt && prior.createdAt && record.createdAt !== prior.createdAt)) {
      throw new Error('ほかの画面で記録が変更されました。一覧を開き直して確認してください。');
    }
    const saved = { ...prior, ...record, fictional:true, createdAt:prior.createdAt || now, updatedAt:now, revision:(prior.revision || 0) + 1 };
    await getResult(items.put(saved));
    return saved;
  });
}

export async function deleteRecord(id, expectedRevision) {
  await transaction(['records','entries'], 'readwrite', async tx => {
    const linked = (await getResult(tx.objectStore('entries').getAll())).find(entry => entry.recordId === id);
    if (linked) throw new Error('活動「' + linked.title + '」が参照しています。活動の関連する調査記録を変更してから削除してください。');
    const store = tx.objectStore('records');
    if (expectedRevision != null) {
      const current = await getResult(store.get(id));
      if (!current || current.revision !== expectedRevision) throw new Error('ほかの画面で記録が変更されました。一覧を開き直して確認してください。');
    }
    await getResult(store.delete(id));
  });
}

function validDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0,10) === value;
}

function validateActivity(row, requireId = false) {
  if (!row || !Object.hasOwn(modules,row.kind) || typeof row.title !== 'string' || !row.title.trim()) {
    throw new Error('活動の種類または件名を読み取れません。');
  }
  if (requireId && (typeof row.id !== 'string' || !row.id)) throw new Error('活動の番号を読み取れません。');
  if (row.revision != null && (!Number.isSafeInteger(row.revision) || row.revision < 1)) throw new Error('活動の更新番号を読み取れません。');
  if (row.fictional != null && row.fictional !== true) throw new Error('このデモでは架空のサンプル活動を扱います。');
  for (const [key,value] of Object.entries(row)) {
    if (!['revision','fictional'].includes(key) && typeof value !== 'string') throw new Error('活動の項目を読み取れません。');
  }
  for (const field of modules[row.kind].fields) {
    const value = row[field.key] || '';
    const invalid = (field.required && !value.trim()) || (value && (
      (field.type === 'date' && !validDay(value)) ||
      (field.type === 'number' && (!value.trim() || !Number.isFinite(Number(value)))) ||
      (field.type === 'select' && !field.options.includes(value))
    ));
    if (invalid) throw new Error('活動の「' + field.label + '」を確認してください。');
  }
  if (row.snapshotData || row.snapshotName || row.snapshotDate) {
    const photo = {name:row.snapshotName, dataUrl:row.snapshotData};
    if (row.kind !== 'monitoring' || !row.snapshotName?.trim() || !validatePhoto(photo) ||
        (row.snapshotDate && !validDay(row.snapshotDate))) {
      throw new Error('定点写真または撮影日を読み取れません。');
    }
  }
  if (row.kind === 'plans' && row.planId) throw new Error('計画の参照先が正しくありません。');
}

async function checkLinks(row, tx) {
  if (row.planId && (await getResult(tx.objectStore('entries').get(row.planId)))?.kind !== 'plans') {
    throw new Error('関連する再生計画が見つかりません。選び直してください。');
  }
  if (row.recordId && !await getResult(tx.objectStore('records').get(row.recordId))) {
    throw new Error('関連する調査記録が見つかりません。選び直してください。');
  }
}

function readFeatures(rows) {
  return {...featureDefaults, ...Object.fromEntries(rows.map(row => [row.key, row.value]))};
}

export function getWorkspace() {
  return transaction(['entries','features'], 'readonly', async tx => {
    const [entries, settings] = await Promise.all(['entries','features'].map(name => getResult(tx.objectStore(name).getAll())));
    return {entries, features:readFeatures(settings)};
  });
}

export function setFeature(key, value) {
  if (!Object.hasOwn(features,key) || typeof value !== 'boolean') throw new Error('機能設定を読み取れません。');
  return transaction(['features'],'readwrite',tx => getResult(tx.objectStore('features').put({key,value})));
}

export function saveActivity(row) {
  validateActivity(row);
  return transaction(['entries','records'],'readwrite', async tx => {
    const store = tx.objectStore('entries');
    await checkLinks(row,tx);
    const now = new Date().toISOString();
    if (!row.id) {
      const saved = {...row, fictional:true, title:row.title.trim(), id:crypto.randomUUID(), revision:1, createdAt:now, updatedAt:now};
      await getResult(store.add(saved));
      return saved;
    }
    const old = await getResult(store.get(row.id));
    if (!old || old.kind !== row.kind || old.revision !== row.revision || (row.updatedAt && old.updatedAt !== row.updatedAt)) {
      throw new Error('ほかの画面で活動が変更されました。一覧から開き直してください。');
    }
    const saved = {...old,...row, fictional:true, title:row.title.trim(), revision:old.revision + 1, updatedAt:now};
    await getResult(store.put(saved));
    return saved;
  });
}

export function deleteActivity(row) {
  return transaction(['entries'],'readwrite', async tx => {
    const store = tx.objectStore('entries');
    const old = await getResult(store.get(row.id));
    if (!old || old.revision !== row.revision || (row.updatedAt && old.updatedAt !== row.updatedAt)) throw new Error('活動が変更されています。一覧から確認してください。');
    if (old.kind === 'plans') {
      const linked = (await getResult(store.getAll())).find(entry => entry.planId === old.id);
      if (linked) throw new Error('「' + linked.title + '」がこの計画を参照しています。先に関連する計画の指定を変更してください。');
    }
    await getResult(store.delete(row.id));
  });
}

export function toLocalXY(point) {
  if (!isPoint(point)) throw new Error('ローカル座標に変換する位置が範囲外です。');
  return {
    x:Number((point.x * LOCAL_COORDINATE_SYSTEM.width).toFixed(4)),
    y:Number((point.y * LOCAL_COORDINATE_SYSTEM.height).toFixed(4))
  };
}
export function gridOf(point) {
  if (!point) return '';
  const column = Math.min(3, Math.floor(point.x * 4));
  const row = Math.min(3, Math.floor(point.y * 4));
  return 'ABCD'[column] + String(row+1);
}
function localDate() {
  const now = new Date();
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
function download(content, mime, name) {
  const blob = new Blob([content], {type:mime});
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // A save sheet may still be holding the reference on mobile browsers.
  setTimeout(() => URL.revokeObjectURL(href), 120000);
}

export function validateBackup(content) {
  if (content?.format !== BACKUP_FORMAT || content.version !== 1 || content.fictional !== true ||
      content.siteName !== DEMO_SITE_NAME ||
      content.recordPointUnits !== 'normalized-0-to-1' ||
      !content.coordinateSystem || !Object.entries(LOCAL_COORDINATE_SYSTEM).every(([key,value]) => content.coordinateSystem[key] === value) ||
      !Array.isArray(content.records) || !content.counters || typeof content.counters !== 'object' ||
      Array.isArray(content.counters)) {
    throw new Error('この公開審査デモで保存したバックアップを選んでください。実地用や旧形式のバックアップは読み込めません。');
  }
  if (content.exportedAt != null && !validText(content.exportedAt)) throw new Error('バックアップの書き出し日時を読み取れません。');
  const high = Object.fromEntries(PREFIXES.map(prefix => [prefix, 0]));
  for (const [prefix,value] of Object.entries(content.counters)) {
    if (!PREFIXES.includes(prefix) || !validCounter(value)) throw new Error('バックアップの番号情報を読み取れません。');
    high[prefix] = value;
  }
  const ids = new Set();
  for (const item of content.records) {
    validateRecord(item, true);
    if (item.fictional !== true) throw new Error('架空サンプルであることを確認できない記録が含まれています。');
    if ((item.revision != null && !validCounter(item.revision)) ||
        (item.createdAt != null && !validText(item.createdAt)) ||
        (item.updatedAt != null && !validText(item.updatedAt))) throw new Error('記録の更新情報を読み取れません。');
    if (ids.has(item.id)) throw new Error('同じ番号が複数回含まれています。台帳は変更されていません。');
    ids.add(item.id);
    const prefix = PREFIX[item.type];
    high[prefix] = Math.max(high[prefix], numberOf(item.id,prefix));
  }
  if (!Array.isArray(content.entries) || !content.features || typeof content.features !== 'object' || Array.isArray(content.features)) {
    throw new Error('バックアップ内の活動と設定を読み取れません。');
  }
  const entryIds = new Set();
  const planIds = new Set();
  for (const row of content.entries) {
    validateActivity(row, true);
    if (row.fictional !== true) throw new Error('架空サンプルであることを確認できない活動が含まれています。');
    if (!row.revision || entryIds.has(row.id)) throw new Error('活動の更新番号または活動番号が正しくありません。');
    entryIds.add(row.id);
    if (row.kind === 'plans') planIds.add(row.id);
  }
  for (const row of content.entries) {
    if ((row.recordId && !ids.has(row.recordId)) || (row.planId && !planIds.has(row.planId))) {
      throw new Error('バックアップに活動の参照先が含まれていません。');
    }
  }
  for (const [key,value] of Object.entries(content.features)) {
    if (!Object.hasOwn(features,key) || typeof value !== 'boolean') throw new Error('機能設定の形式が正しくありません。');
  }
  return structuredClone({...content, counters:high});
}

export function buildBackup(snapshot, exportedAt = '') {
  return validateBackup({
    format:BACKUP_FORMAT, version:1, siteName:DEMO_SITE_NAME, fictional:true, notice:DEMO_NOTICE,
    coordinateSystem:{...LOCAL_COORDINATE_SYSTEM}, recordPointUnits:'normalized-0-to-1',
    exportedAt, counters:snapshot.counters, records:snapshot.records, entries:snapshot.entries, features:snapshot.features
  });
}

export async function exportBackup() {
  const names = ['records','counters','entries','features'];
  const [records, values, entries, settings] = await transaction(names, 'readonly', tx =>
    Promise.all(names.map(name => getResult(tx.objectStore(name).getAll()))));
  const counters = Object.fromEntries(values.map(row => [row.prefix, row.value]));
  const content = buildBackup({records,counters,entries,features:readFeatures(settings)}, new Date().toISOString());
  download(JSON.stringify(content,null,2), 'application/json', DEMO_SITE_NAME + '_サンプルバックアップ_' + localDate() + '.json');
}

export async function restoreBackup(file) {
  let parsed;
  try {
    parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('バックアップのJSONファイルを読み取れません。');
  }
  // Validate fully before opening a write transaction. Real-world and legacy files cannot replace the demo.
  const content = validateBackup(parsed);
  await transaction(STORE_NAMES, 'readwrite', async tx => {
    const counters = tx.objectStore('counters');
    const existing = await getResult(counters.getAll());
    const high = {...content.counters};
    for (const row of existing) {
      if (PREFIXES.includes(row.prefix)) high[row.prefix] = Math.max(high[row.prefix], row.value);
    }
    for (const name of ['records','counters','entries','features']) tx.objectStore(name).clear();
    for (const item of content.records) tx.objectStore('records').add(item);
    for (const row of content.entries) tx.objectStore('entries').add(row);
    for (const [key,value] of Object.entries(content.features)) tx.objectStore('features').put({key,value});
    for (const prefix of PREFIXES) counters.put({prefix, value:high[prefix]});
    tx.objectStore('meta').put({key:SEED_MARKER, value:true});
  });
  return content.records.length;
}

function safeCSV(value) {
  const text = String(value ?? '');
  const protectedText = /^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\n\r]/.test(text) ? "'" + text : text;
  return '"' + protectedText.replaceAll('"','""') + '"';
}
function validateExportRecords(records) {
  if (!Array.isArray(records)) throw new Error('書き出す記録を読み取れません。');
  for (const row of records) {
    validateRecord(row, true);
    if (row.fictional !== true) throw new Error('このデモの架空サンプル記録のみ書き出せます。');
  }
}

export function buildCSV(records) {
  validateExportRecords(records);
  const header = ['番号','分類','観察日（サンプル）','名称・種名候補','種名の判定','位置の根拠','区画（頂点順）','先頭のX（m）','先頭のY（m・下向き）','ローカルX Y（頂点順・m）','向き','観察方法','メモ','写真ファイル名','更新日時','架空データ','座標の説明'];
  const rows = [header, ...records.map(r => {
    const coords = r.points.map(toLocalXY);
    return [r.id,TYPES[r.type],r.date,r.name,r.identification,r.positionStatus,r.points.map(gridOf).join(' → '),
      coords[0]?.x,coords[0]?.y,coords.map(p => p.x + ' ' + p.y).join(' / '),r.direction,r.observationMethod,r.note,
      r.photos.map(p=>p.name).join(' / '),r.updatedAt,'true（架空サンプル）','左上原点・右向きX・下向きY、単位m。104×76mの架空図で実地との対応なし'];
  })];
  return '\uFEFF'+rows.map(row => row.map(safeCSV).join(',')).join('\r\n')+'\r\n';
}

export function exportCSV(records) {
  download(buildCSV(records), 'text/csv;charset=utf-8', DEMO_SITE_NAME + '_サンプル台帳_' + localDate() + '.csv');
}

export function buildLocalJSON(records) {
  validateExportRecords(records);
  return {
    format:LOCAL_EXPORT_FORMAT, siteName:DEMO_SITE_NAME, fictional:true, notice:DEMO_NOTICE,
    description:'独自JSON形式。ローカルXYメートル座標の図形と台帳です。地球上の位置との対応はありません。',
    coordinateSystem:{...LOCAL_COORDINATE_SYSTEM},
    records:records.map(r => {
      const points = r.points.map(toLocalXY);
      const kind = !points.length ? 'unplaced' : r.type === 'zone' ? 'polygon' :
        r.type === 'fence' && points.length > 1 ? 'polyline' : 'point';
      return {
        id:r.id, type:r.type, category:TYPES[r.type], fictional:true,
        geometry:{kind, points, closed:kind === 'polygon'},
        name:r.name || '', date:r.date || '', positionStatus:r.positionStatus || '',
        identification:r.identification || '', note:r.note || '',
        direction:r.direction || '', observationMethod:r.observationMethod || '',
        grid:r.points.map(gridOf), photoNames:r.photos.map(p=>p.name)
      };
    })
  };
}

export function exportLocalJSON(records) {
  download(JSON.stringify(buildLocalJSON(records),null,2), 'application/json', DEMO_SITE_NAME + '_ローカルXY_' + localDate() + '.json');
}
