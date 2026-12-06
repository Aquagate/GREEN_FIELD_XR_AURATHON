import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoData, DEMO_FORMAT, LOCAL_EXPORT_FORMAT, DEMO_FEATURES} from '../docs/demo-data.js';
import {toLocalXY, buildLocalJSON, buildCSV, buildBackup, validateBackup, restoreBackup} from '../docs/data.js';
import {monitoringSeriesKey} from '../docs/coordination-schema.js';

const backup = () => buildBackup(createDemoData(), '2026-10-01T00:00:00.000Z');

test('demo contains only clearly labelled fictional records and the specified ten tree positions', () => {
  const {records,entries,features,counters} = createDemoData();
  assert.equal(records.length,15);
  assert.deepEqual(records.filter(r => r.type === 'tree').map(r => r.points[0]), [
    [.22,.24], [.36,.20], [.54,.18], [.72,.25], [.80,.43],
    [.65,.54], [.44,.43], [.27,.52], [.29,.73], [.59,.76]
  ].map(([x,y]) => ({x,y})));
  assert.deepEqual(Object.fromEntries(['tree','organism','bench','fence','zone'].map(type =>
    [type, records.filter(r => r.type === type).length])), {tree:10,organism:2,bench:1,fence:1,zone:1});
  assert.deepEqual(records.find(r => r.type === 'zone').points,
    [[.12,.12],[.42,.12],[.42,.36],[.12,.36]].map(([x,y]) => ({x,y})));
  assert.ok(records.every(r => r.fictional === true && r.note.includes('サンプル') && r.photos.length === 0));
  assert.ok(entries.every(r => r.fictional === true && r.note.includes('サンプル') && r.title.includes('サンプル')));
  assert.ok(records.filter(r => ['tree','organism'].includes(r.type)).every(r => r.identification === '候補'));
  assert.deepEqual(features,DEMO_FEATURES);
  assert.ok(Object.values(features).every(Boolean));
  assert.deepEqual(counters,{T:10,O:2,F:2,Z:1});
  assert.doesNotMatch(JSON.stringify({records,entries}), /https?:\/\/|latitude|longitude|EPSG/i);
});

test('seed templates are fresh, so an edit cannot contaminate a later reset', () => {
  const changed = createDemoData();
  changed.records[0].name = 'changed';
  changed.records[0].points[0].x = .99;
  changed.records[0].photos.push({name:'changed'});
  changed.entries[0].title = 'changed';
  changed.features.plans = false;
  const fresh = createDemoData();
  assert.match(fresh.records[0].name,/コナラ/);
  assert.equal(fresh.records[0].points[0].x,.22);
  assert.equal(fresh.records[0].photos.length,0);
  assert.match(fresh.entries[0].title,/A案/);
  assert.equal(fresh.features.plans,true);
});

test('plans, discussion, work and before/after observations are linked coherently', () => {
  const {entries,records} = createDemoData();
  assert.deepEqual(Object.fromEntries(['plans','meetings','actions','monitoring'].map(kind =>
    [kind,entries.filter(e => e.kind === kind).length])), {plans:2,meetings:1,actions:1,monitoring:2});
  const recordIds = new Set(records.map(r => r.id));
  const planIds = new Set(entries.filter(e => e.kind === 'plans').map(e => e.id));
  assert.ok(entries.every(e => !e.recordId || recordIds.has(e.recordId)));
  assert.ok(entries.every(e => !e.planId || planIds.has(e.planId)));
  const [before,after] = entries.filter(e => e.kind === 'monitoring');
  assert.equal(before.phase,'整備前');
  assert.equal(after.phase,'整備後');
  assert.ok(before.date < after.date);
  assert.equal(monitoringSeriesKey(before,'zone'),monitoringSeriesKey(after,'zone'));
  assert.doesNotThrow(() => validateBackup(backup()));
});

test('local XY is metres from the top left, with Y increasing downwards', () => {
  assert.deepEqual(toLocalXY({x:0,y:0}),{x:0,y:0});
  assert.deepEqual(toLocalXY({x:1,y:1}),{x:104,y:76});
  assert.deepEqual(toLocalXY({x:.22,y:.24}),{x:22.88,y:18.24});
  assert.deepEqual(toLocalXY({x:.5,y:.5}),{x:52,y:38});
  for (const point of [{x:-.1,y:0},{x:0,y:1.1},{x:NaN,y:0},null]) {
    assert.throws(() => toLocalXY(point),/範囲外/);
  }
});

test('local JSON has an explicit custom format and no georeferenced geometry', () => {
  const {records} = createDemoData();
  const result = buildLocalJSON(records);
  assert.equal(result.format,LOCAL_EXPORT_FORMAT);
  assert.match(result.description,/独自JSON/);
  assert.equal(result.fictional,true);
  assert.deepEqual(result.coordinateSystem,{
    type:'local-cartesian', unit:'m', width:104, height:76,
    origin:'top-left', xDirection:'right', yDirection:'down', georeferenced:false
  });
  assert.deepEqual(result.records[0].geometry,{kind:'point',points:[{x:22.88,y:18.24}],closed:false});
  const polygon = result.records.find(r => r.type === 'zone').geometry;
  assert.equal(polygon.kind,'polygon');
  assert.equal(polygon.closed,true);
  assert.equal(polygon.points.length,4);
  assert.deepEqual(polygon.points[0],{x:12.48,y:9.12});
  assert.equal(result.records.find(r => r.type === 'fence').geometry.kind,'polyline');
  assert.doesNotMatch(JSON.stringify(result),/FeatureCollection|GeoJSON|longitude|latitude|EPSG/);
  result.records[0].geometry.points[0].x = 0;
  assert.equal(records[0].points[0].x,.22);
});

test('CSV carries local units and fictional labels, preserves text and protects spreadsheet formulas', () => {
  const {records} = createDemoData();
  records[0].name = '=1+1';
  records[0].note = 'line one,\n"two"';
  const csv = buildCSV(records);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv,/先頭のX（m）/);
  assert.match(csv,/先頭のY（m・下向き）/);
  assert.match(csv, /"22\.88","18\.24","22\.88 18\.24"/);
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"line one,\n""two"""'));
  assert.match(csv,/true（架空サンプル）/);
  assert.doesNotMatch(csv,/緯度|経度/);
});

test('backups round trip through pure validation without mutating caller data', () => {
  const original = createDemoData();
  const content = buildBackup(original,'2026-10-01T00:00:00.000Z');
  assert.equal(content.format,DEMO_FORMAT);
  assert.equal(content.version,1);
  assert.equal(content.recordPointUnits,'normalized-0-to-1');
  assert.equal(content.coordinateSystem.georeferenced,false);
  const restored = validateBackup(JSON.parse(JSON.stringify(content)));
  assert.deepEqual(restored.records,original.records);
  assert.deepEqual(restored.entries,original.entries);
  assert.deepEqual(restored.features,original.features);
  restored.records[0].name = 'changed';
  assert.notEqual(content.records[0].name,'changed');
  content.entries[0].title = 'changed';
  assert.notEqual(original.entries[0].title,'changed');
});

test('real-world or legacy backup formats are rejected before any database access', async () => {
  for (const version of [1,2]) {
    const legacy = {...backup(),format:'legacy-fieldnotes',version};
    assert.throws(() => validateBackup(legacy),/旧形式/);
    await assert.rejects(restoreBackup({text:async () => JSON.stringify(legacy)}),/旧形式/);
  }
  const wrongUnits = backup();
  wrongUnits.recordPointUnits = 'metres';
  assert.throws(() => validateBackup(wrongUnits),/バックアップ/);
  const georeferenced = backup();
  georeferenced.coordinateSystem.georeferenced = true;
  assert.throws(() => validateBackup(georeferenced),/バックアップ/);
});

test('unlabelled real-data imports and exports cannot masquerade as demo data', () => {
  for (const target of ['top','record','entry']) {
    const content = backup();
    if (target === 'top') delete content.fictional;
    if (target === 'record') delete content.records[0].fictional;
    if (target === 'entry') delete content.entries[0].fictional;
    assert.throws(() => validateBackup(content),/サンプル|バックアップ/);
  }
  const {records} = createDemoData();
  delete records[0].fictional;
  assert.throws(() => buildLocalJSON(records),/サンプル/);
  assert.throws(() => buildCSV(records),/サンプル/);
});

test('corrupt references, duplicate IDs, invalid positions and broken zones are rejected before restore', () => {
  const missingReference = backup();
  missingReference.entries.find(e => e.kind === 'meetings').planId = 'missing';
  assert.throws(() => validateBackup(missingReference),/参照先/);
  const duplicate = backup();
  duplicate.records.push(structuredClone(duplicate.records[0]));
  assert.throws(() => validateBackup(duplicate),/同じ番号/);
  const invalidPoint = backup();
  invalidPoint.records[0].points[0].x = 104;
  assert.throws(() => validateBackup(invalidPoint),/位置/);
  const invalidZone = backup();
  invalidZone.records.find(r => r.type === 'zone').points =
    [[.1,.1],[.5,.5],[.1,.5],[.5,.1]].map(([x,y]) => ({x,y}));
  assert.throws(() => validateBackup(invalidZone),/区画/);
});
