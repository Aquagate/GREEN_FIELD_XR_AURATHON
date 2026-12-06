import {createMap,gridCell} from './map.js';
import {openEditor} from './editor.js';
import {renderSpecies} from './species.js';
import {createCoordination} from './coordination.js';
import {createReport} from './coordination-report.js';
import {features as featureCatalog, featureDefaults} from './features.js';
import {isValidZone,getWorkspace,setFeature,saveActivity,deleteActivity,listRecords,saveRecord,deleteRecord,exportBackup,restoreBackup,exportCSV,exportLocalJSON,ensureDemoData,resetDemoData} from './data.js';

const paths={
 zone:'<path d="m3 7 12-4 6 10-9 8-9-5z" stroke-dasharray="3 2"/>',
 coord:'<path d="M7 4h12v16H4V6h3m1-3h6v4H8zM8 11h7m-7 4h7"/>',
 settings:'<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h2m4 0h12"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>',
 map:'<path d="m2.5 5 6-2 7 3 6-2v15l-6 2-7-3-6 2zM8.5 3v15m7-12v15"/>',
 book:'<path d="M3 4h6c2 0 3 1 3 2 0-1 1-2 3-2h6v15h-6c-2 0-3 1-3 2 0-1-1-2-3-2H3zM12 6v15"/>',
 camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3.4"/>',
 box:'<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v12c0 4 16 4 16 0v-12M4 12c0 4 16 4 16 0"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
 locate:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
 expand:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
 tree:'<path d="m12 2-5 7h2l-4 6h5v6h4v-6h5l-4-6h2z"/>',
 leaf:'<path d="M20 4c-1 4 2 12-7 14-4 1-8-1-8-5 0-8 10-6 15-9Z"/><path d="M4 21c2-5 6-9 12-12"/>',
 bench:'<path d="M5 6.5h14v5H5zM3 15h18M5 15v5m14-5v5M7 12v3m10-3v3"/>',
 fence:'<path d="M4 21V6l2-2 2 2v15m8 0V6l2-2 2 2v15M8 10h8m-8 6h8"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',close:'<path d="m5 5 14 14M19 5 5 19"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
 upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
 search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
 print:'<path d="M7 8V3h10v5M7 17H3V9h18v8h-4M7 14h10v7H7z"/>'
};
function svg(name){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>'}
for(const el of document.querySelectorAll('[data-icon]')) el.innerHTML=svg(el.dataset.icon);
const $=id=>document.getElementById(id);
const kind={tree:['樹木','tree'],organism:['生きもの','leaf'],bench:['ベンチ','bench'],fence:['柵','fence'],other:['その他の設備','pin'],zone:['管理区画','zone']};
const group=type=>['tree','organism','zone'].includes(type)?type:'equip';
const node=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el};
const icon=name=>{const el=node('i');el.dataset.icon=name;el.innerHTML=svg(name);return el};
let records=[], tab='map', layer='plan', filter='all', picking=null, editing=false, toastTimer, refreshId=0;
let entries = [], features = {...featureDefaults};
const getRecords = () => records;
const getEntries = () => entries;
const coordination = createCoordination({
 root:$('coord-view'), getRecords, getEntries, getFeatures:() => features,
 onSave:async row => { const saved = await saveActivity(row); await changed(); return saved; },
 onDelete:async row => { await deleteActivity(row); await changed(); },
 onReport:() => switchTab('report'), onSettings:openSettings, onOpenRecord:edit
});
const report = createReport({root:$('report-view'), getRecords, getEntries});
const views = ['map','ledger','guide','coord','report'];
const chat=typeof BroadcastChannel==='function'?new BroadcastChannel('green-field-aurathon-demo-changes'):null;
function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>{$('toast').hidden=true},4300)}
const map=createMap($('map-canvas'),{
 onTap(p){if(picking){if(picking.isLine)picking.points.push(p);else picking.points=[p];paintPick()}else edit({type:'tree',points:[p],positionStatus:'デモ図面で指定'})},
 onSelect(id){const r=records.find(v=>v.id===id);if(r&&!picking)edit(r)}
});
function switchTab(name,changeUrl=true){
 if(!views.includes(name) || (name === 'guide' && !features.guide) || (name === 'report' && !features.reports)) name='map';
 if(picking && name!=='map') return;
 tab=name;
 for(const v of views) $(v+'-view').hidden=v!==name;
 const activeNav = name === 'report' ? 'coord' : name;
 document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===activeNav);if(b.dataset.tab===activeNav)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 $('add').hidden = ['coord','report'].includes(name);
 $('workspace-label').textContent = name === 'coord' ? '緑地の活動記録' : name === 'report' ? '活動報告' : '緑地の現地調査';
 $('report-back').hidden = name !== 'report';
 if (name === 'coord') coordination.render();
 if (name === 'report') report.render();
 if(changeUrl && location.hash!=='#'+name)history.replaceState(null,'','#'+name);
 if(name==='ledger') renderLedger();
}
for(const b of document.querySelectorAll('[data-tab],[data-go]')) b.onclick=()=>switchTab(b.dataset.tab||b.dataset.go);
document.querySelector('.brand').onclick=event=>{event.preventDefault();switchTab('map')};
window.addEventListener('hashchange',()=>switchTab(location.hash.slice(1),false));
function updateCounts(){
 for(const g of ['tree','organism','equip','zone']) $('count-'+g).textContent=records.filter(r=>group(r.type)===g).length;
}
async function refresh(){
 const i=++refreshId;
 const [updated, workspace]=await Promise.all([listRecords(),getWorkspace()]);
 if(refreshId!==i)return;
 entries=workspace.entries;
 features=workspace.features;
 records=updated;map.setRecords(visibleRecords());updateCounts();renderLedger();renderPrint();
 applyFeatures();
 if (tab==='coord') coordination.render();
 if (tab==='report') report.render();
 const priorOpen=$('species-index').querySelector('details')?.open;
 const section=renderSpecies(records,r=>edit(r));$('species-index').replaceChildren(section);
 if(priorOpen){const details=section.matches('details')?section:section.querySelector('details');if(details)details.open=true;}
}
chat?.addEventListener('message',()=>refresh().catch(e=>toast(e.message)));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(e=>toast(e.message))});
function changed(){chat?.postMessage('changed');return refresh()}
function changeLayer(name){layer=name;map.setLayer(layer);document.querySelectorAll('[data-layer]').forEach(btn=>{if(btn.tagName!=='BUTTON')return;const active=btn.dataset.layer===layer;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active))})}
for(const b of document.querySelectorAll('button[data-layer]'))b.onclick=()=>changeLayer(b.dataset.layer);
$('zoom-in').onclick=()=>map.zoomBy(1.45);$('zoom-out').onclick=()=>map.zoomBy(1/1.45);$('reset').onclick=()=>map.reset();
function paintPick(){
 if(!picking) return;
 map.setDraft(picking.points,picking.isZone);
 $('pick-count').textContent=picking.isLine?picking.points.length+'点':picking.points.length?'区画 '+gridCell(picking.points[0]):'';
 $('pick-undo').hidden=!picking.isLine;$('pick-undo').disabled=!picking.points.length;
 $('pick-ok').disabled=picking.isZone ? !isValidZone(picking.points) : picking.isLine ? picking.points.length<2 : !picking.points.length;
}
function pick(points,isLine,isZone=false){
 return new Promise(resolve=>{
   const before=tab;switchTab('map');picking={points:[...points],isLine,isZone,resolve,before};
   document.body.classList.add('picking');$('pick-controls').hidden=false;$('add').disabled=true;
   $('pick-title').textContent=isZone?'管理区画の角を外周に沿って3点以上タップ':isLine?'柵の端・曲がり角を順番にタップ':'木や設備などの位置をタップ';
   paintPick();$('pick-controls').scrollIntoView({block:'nearest'});
 })
}
function finishPick(answer){
 if(!picking)return;const {resolve,before}=picking;picking=null;map.setDraft([]);document.body.classList.remove('picking');
 $('pick-controls').hidden=true;$('add').disabled=false;switchTab(before);resolve(answer)
}
$('pick-cancel').onclick=()=>finishPick(null);$('pick-undo').onclick=()=>{picking?.points.pop();paintPick()};
$('pick-ok').onclick=()=>{if(picking&&!$('pick-ok').disabled)finishPick([...picking.points])};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&picking){e.preventDefault();finishPick(null)}});
async function edit(record={}){
 if(editing||picking)return;editing=true;let savedId='';
 try{
 const result=await openEditor({record,allowZone:features.zones,onPick:pick,onSave:async value=>{const saved=await saveRecord(value);savedId=saved.id;await changed()},onDelete:async value=>{await deleteRecord(value.id,value.revision);await changed()}});
 if(result==='saved')toast(savedId+' を保存しました。');else if(result==='deleted')toast('記録を削除しました。')
 }catch(e){toast(e.message||'記録を開けませんでした。')}finally{editing=false}
}
$('add').onclick=()=>edit();
$('draw-zone').onclick=async () => {
 if (picking || editing || !features.zones) return;
 const points = await pick([],true,true);
 if (points) await edit({type:'zone',points,positionStatus:'デモ図面で指定'});
};
function visibleRecords() { return features.zones ? records : records.filter(record => record.type !== 'zone'); }
const filterNames={all:'すべて',tree:'樹木',organism:'生きもの',equip:'設備',zone:'管理区画'};
for(const [value,label] of Object.entries(filterNames)){
 const btn=node('button','',label);btn.dataset.filter=value;btn.onclick=()=>setFilter(value);$('filters').append(btn)
}
function setFilter(value){filter=value;renderLedger()}
for(const btn of document.querySelectorAll('[data-stat]'))btn.onclick=()=>{setFilter(btn.dataset.stat);$('search').value='';switchTab('ledger')};
function filtered(){
 const q=$('search').value.trim().normalize('NFKC').toLowerCase();
 return visibleRecords().filter(r=>(filter==='all'||group(r.type)===filter) && [r.id,r.name,r.note,kind[r.type][0],...(r.points||[]).map(gridCell)].join(' ').normalize('NFKC').toLowerCase().includes(q)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||b.id.localeCompare(a.id))
}
function renderLedger(){
 document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('active',b.dataset.filter===filter);b.setAttribute('aria-pressed',String(b.dataset.filter===filter))});
 const dest=$('ledger-body');dest.replaceChildren();const shown=filtered();
 if(!shown.length){
 const area=node('div','empty');area.append(icon('book'),node('h3','',visibleRecords().length?'該当する記録がありません':'最初の記録をつける'),node('p','',visibleRecords().length?'分類や検索条件を変えて、もう一度探せます。':'木の名前が分からなくても、写真と位置から始められます。'));
 if(!visibleRecords().length){const b=node('button','primary','記録を追加');b.onclick=()=>edit({type:{organism:'organism',equip:'bench',zone:'zone'}[filter]||'tree'});area.append(b)}dest.append(area);return;
 }
 for(const r of shown){
 const row=node('div','ledger-row'),badge=node('span','rowkind '+group(r.type));badge.append(icon(kind[r.type][1]));
 const b=node('button','ledger-title'),text=node('span');text.append(node('b','',r.id+'　'+(r.name||kind[r.type][0]+(['equip','zone'].includes(group(r.type))?'':'（種名未入力）'))),node('small','',[r.date,r.identification,r.photos.length?'写真 '+r.photos.length+'枚':''].filter(Boolean).join('　·　')));b.append(badge,text);b.onclick=()=>edit(r);row.append(b);
 if(r.points?.length){const p=node('button','row-pin');p.append(icon('pin'),document.createTextNode(r.points.map(gridCell).filter((v,i,a)=>!i||v!==a[i-1]).join('→')));p.title='地図で位置を表示';p.onclick=()=>{switchTab('map');requestAnimationFrame(()=>map.focus(r.points));toast(r.id+' の位置を表示しています。')};row.append(p)}else row.append(node('small','','位置未記入'));
 dest.append(row)
 }
}
$('search').addEventListener('input',renderLedger);
function renderPrint(){
 const dest=$('print-ledger');dest.replaceChildren(node('h2','','こもれび再生緑地　公開デモ台帳｜合成データ・XR未実装'));
 const table=node('table');const head=table.createTHead().insertRow();for(const h of ['番号','分類','樹種・名称','判定','観察日','区画','メモ'])head.append(node('th','',h));
 const body=table.createTBody();
 for(const r of [...visibleRecords()].sort((a,b)=>a.id.localeCompare(b.id))){const row=body.insertRow();for(const s of [r.id,kind[r.type][0],r.name,r.identification,r.date,r.points.map(gridCell).join('→'),r.note])row.append(node('td','',s||'—'))}
 if(!visibleRecords().length){const cell=body.insertRow().insertCell();cell.colSpan=7;cell.textContent='現地記録はまだありません。'}dest.append(table)
}
const reportBack = node('button','soft','活動ノートに戻る');
reportBack.id = 'report-back';
reportBack.hidden = true;
reportBack.onclick = () => switchTab('coord');
$('add').after(reportBack);

function openSettings(){
 if (!picking && !$('settings-dialog').open) {
   $('settings-status').textContent = '';
   $('settings-dialog').showModal();
 }
}
$('settings-open').onclick = openSettings;
for (const [key, setting] of Object.entries(featureCatalog)) {
 const toggle = node('input');
 toggle.type = 'checkbox';
 toggle.dataset.feature = key;
 toggle.setAttribute('role','switch');
 const label = node('label','feature-row');
 const copy = node('span');
 const title = node('strong','',setting.label);
 title.id = 'feature-label-'+key;
 toggle.setAttribute('aria-labelledby', title.id);
 copy.append(title,node('small','',setting.detail));
 label.append(copy,toggle);
 $(['guide','zones'].includes(key) ? 'field-settings' : 'activity-settings').append(label);
 toggle.checked = setting.initial;
 toggle.onchange = async () => {
   const desired = toggle.checked;
   toggle.disabled = true;
   try { await setFeature(key, desired); await changed(); }
   catch (err) { toggle.checked = features[key]; $('settings-status').textContent = err.message; }
   finally { toggle.disabled = false; }
 };
}
function applyFeatures(){
 for (const item of document.querySelectorAll('[data-zone-ui],[data-filter="zone"]')) item.hidden = !features.zones;
 if (!features.zones && filter === 'zone') setFilter('all');
 for (const toggle of document.querySelectorAll('[data-feature]')) toggle.checked = features[toggle.dataset.feature];
 for (const b of document.querySelectorAll('[data-go="guide"],[data-tab="guide"]')) b.hidden = !features.guide;
 if ((tab === 'guide' && !features.guide) || (tab === 'report' && !features.reports)) switchTab('map');
}
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).close();
for(const d of document.querySelectorAll('dialog.utility'))d.addEventListener('click',e=>{if(e.target!==d)return;const box=d.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)d.close()});
$('data-open').onclick=()=>{if(picking)return;$('data-status').textContent='';$('data-dialog').showModal()};
$('source-open').onclick=()=>$('source-dialog').showModal();
$('source-details').innerHTML="<p><strong>こもれび再生緑地は、このデモのために合成した架空の場所です。</strong>地図全体は104 m × 76 mという仮定の大きさで、A1〜D4は位置を伝えるための区画です。実在する地名・境界・座標との対応はありません。</p><p><strong>平面図・樹冠イメージ</strong><br>地形、園路、樹冠、設備をプログラムで描いた模式図です。樹冠イメージは航空写真ではありません。</p><p><strong>相対高さ</strong><br>架空の基準面から0〜8 mの高低差を表した合成データです。実測標高ではなく、地形を見ながら記録する操作を試すための背景です。</p><p><strong>位置データと保存</strong><br>左上を原点としたローカルXY座標を使い、GPSや写真の位置情報は取得しません。追加・編集はこのブラウザ内に保存されます。データ管理からCSVやJSONに書き出せます。</p>";
const dataAction=(id,task)=>{$(id).onclick=async()=>{try{await task();$('data-status').textContent='ファイルを書き出しました。'}catch(e){$('data-status').textContent=e.message||'出力できませんでした。'}}};
dataAction('backup',exportBackup);dataAction('csv',()=>exportCSV(records));dataAction('geo',()=>exportLocalJSON(records));$('ledger-export').onclick=()=>exportCSV(filtered());
$('restore').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(!confirm('「'+f.name+'」を復元します。現行形式では現地台帳・活動・設定を置き換えます。以前の形式では現地台帳のみを置き換えます。続けますか？'))return;
try{const n=await restoreBackup(f);await changed();$('data-status').textContent='復元しました。現地記録 '+n+' 件、活動 '+entries.length+' 件。'}catch(error){$('data-status').textContent=error.message||'復元できませんでした。'}};
$('print').onclick=()=>{$('data-dialog').close();switchTab('map');map.reset();renderPrint();requestAnimationFrame(()=>requestAnimationFrame(()=>window.print()))};
$('review-start').onclick=()=>{
 const sample=records.find(r=>r.id==='T001') || records.find(r=>r.type==='tree');
 if(sample) {switchTab('map');map.focus(sample.points);edit(sample);}
 else toast('サンプルがありません。「デモを初期状態に戻す」で復元できます。');
};
$('demo-reset').onclick=async()=>{
 if(editing || picking)return;
 if(!confirm('この公開デモで追加・編集した記録を消して、架空サンプルに戻します。必要な記録は先にバックアップしてください。'))return;
 const button=$('demo-reset');button.disabled=true;
 try{await resetDemoData();await changed();$('search').value='';setFilter('all');switchTab('map');map.reset();toast('架空サンプルを初期状態に戻しました。');}
 catch(error){toast(error.message||'初期状態に戻せませんでした。');}
 finally{button.disabled=false;}
};
$('add').disabled=true;$('review-start').disabled=true;$('demo-reset').disabled=true;
switchTab('map',false);
ensureDemoData().then(()=>refresh()).then(()=>{
 switchTab(location.hash.slice(1),false);
 $('add').disabled=false;$('review-start').disabled=false;$('demo-reset').disabled=false;
}).catch(e=>toast(e.message||'端末の保存機能を利用できません。'));

