import {gridCell} from './map.js';
import {isValidZone} from './data.js';
import {attachTreeGuide} from './tree-guide.js';

const kinds = {
  tree: { label: '樹木', name: '樹種名・候補', placeholder: '分かる範囲で記入', icon: 'tree' },
  organism: { label: '生きもの', name: '生きものの名前・候補', placeholder: '例：小鳥、白い花の草', icon: 'leaf' },
  bench: { label: 'ベンチ', name: '呼び名', placeholder: '例：入口近くのベンチ', icon: 'bench' },
  fence: { label: '柵', name: '呼び名', placeholder: '例：道路沿いの柵', icon: 'fence' },
  other: { label: 'その他の設備', name: '設備の名前', placeholder: '例：案内板、街灯', icon: 'pin' },
  zone: { label: '管理区画（協議用）', name: '区画名', placeholder: '例　林縁の観測区', icon: 'zone' },
};

const paths = {
  zone: '<path d="m3 7 8-4 9 5-3 12-13-2z" stroke-dasharray="3 2"/>',
  tree: '<path d="m12 2-5 7h2l-4 6h5v5h4v-5h5l-4-6h2z"/>',
  leaf: '<path d="M20 4c-1 4 2 12-7 14-4 1-8-1-8-5 0-8 10-6 15-9Z"/><path d="M4 21c2-5 6-9 12-12"/>',
  bench: '<path d="M5 7h14v5H5zM3 15h18M5 15v5m14-5v5M7 12v3m10-3v3"/>',
  fence: '<path d="M4.5 21V6l2-2 2 2v15M15.5 21V6l2-2 2 2v15M8.5 10h7m-7 6h7"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.2"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1"/><path d="m4 18 5-5 4 3 3-4 5 6"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  check: '<path d="m5 12 4 4L19 6"/>'
};

function icon(name) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>';
}
function options(values) {
  return values.map(value => '<option>' + value + '</option>').join('');
}
function today() {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export async function preparePhoto(file, maxSide = 1850, quality = 0.85) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    await new Promise((ok, fail) => {
      image.onload = ok;
      image.onerror = () => fail(new Error('画像形式を読み取れません。JPEGかPNGで追加してください。'));
      image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('画像の大きさを読み取れません。');
    const ratio = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('画像を読み込めません。もう一度試してください。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (!dataUrl.startsWith('data:image/')) throw new Error('写真を変換できませんでした。');
    return { name: file.name || 'photo.jpg', dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function openEditor({record = {}, onPick, onSave, onDelete, allowZone = true}) {
  const priorFocus = document.activeElement;
  const draft = { ...record, type: kinds[record.type] && (record.type !== 'zone' || record.id || allowZone) ? record.type : 'tree',
    points: (record.points || []).map(point => ({...point})), photos: [...(record.photos || [])] };
  const fresh = !draft.id;
  const overlay = document.createElement('dialog');
  overlay.className = 'field-editor';
  overlay.setAttribute('aria-labelledby', 'fe-title');
  const speciesStates = ['未判定', '候補', '確認'];
  const positionStates = ['デモ図面で指定', 'サンプル配置'];
  const methods = ['目視', '鳴き声', '痕跡', '写真・動画で確認', 'その他'];
  overlay.innerHTML = `
    <div class="fe-shell">
      <header class="fe-header"><div class="fe-head-icon" data-el="kindIcon"></div><div class="fe-titling"><span class="fe-id" data-el="id"></span><h2 id="fe-title" tabindex="-1" data-el="title"></h2></div>
        <button type="button" class="fe-icon-button fe-dismiss" aria-label="閉じる" data-el="close">${icon('close')}</button></header>
      <div class="fe-scroll" data-el="scroll">
        <div class="fe-pair">
          <label class="fe-label">記録の種類<span class="fe-select"><select data-el="type"></select>${icon('chevron')}</span></label>
          <label class="fe-label">記録日<input type="date" data-el="date"></label>
        </div>
        <section class="fe-section"><h3>図面上の位置</h3>
          <div class="fe-location"><div class="fe-loc-icon">${icon('pin')}</div><div class="fe-loc-info"><strong data-el="posLabel"></strong><small data-el="posHelp"></small></div>
            <button type="button" class="fe-secondary fe-pick" data-el="pick"></button></div>
          <div data-el="positionControls" class="fe-position-controls"><label class="fe-inline-label">位置の根拠<span class="fe-select"><select data-el="positionStatus">${options(positionStates)}</select>${icon('chevron')}</span></label>
            <button type="button" class="fe-link-button" data-el="clearPos">位置を外す</button></div>
        </section>
        <section class="fe-section"><h3>写真 <span class="fe-count" data-el="photoCount"></span></h3><p class="fe-note">追加した写真はこのブラウザ内だけに保存されます。撮影位置は利用しません。</p>
          <div data-el="photos" class="fe-photos"></div>
          <div class="fe-photo-actions">
            <label class="fe-photo-action">${icon('camera')}<span>撮影する</span><input type="file" data-el="camera" accept="image/*" capture="environment" aria-label="写真を撮影する"></label>
            <label class="fe-photo-action">${icon('image')}<span>写真を選ぶ</span><input type="file" data-el="gallery" accept="image/*" multiple aria-label="写真を選ぶ"></label>
          </div>
          <p class="fe-status" data-el="photoStatus" role="status" aria-live="polite"></p>
        </section>
        <section class="fe-section fe-fields">
          <div class="fe-name-row"><label class="fe-label"><span data-el="nameLabel"></span><input type="text" data-el="name" autocomplete="off"></label>
            <label class="fe-label" data-el="identWrap">種名の判定<span class="fe-select"><select data-el="ident">${options(speciesStates)}</select>${icon('chevron')}</span></label></div>
          <details class="fe-tree-key" data-el="guide"><summary>葉・冬芽の特徴から候補を探す</summary>
            <div class="fe-key-content">
              <p>国内の樹木8種を見比べる早見表です。合うものがなければ、名前を空欄のまま記録できます。</p>
              <label class="fe-label">目の前の木で見える特徴<span class="fe-select"><select data-el="guideGroup"></select>${icon('chevron')}</span></label>
              <p class="fe-key-tip" data-el="guideTip"></p><ul data-el="guideList"></ul>
            </div>
          </details>
          <p class="fe-status fe-guide-status" data-el="guideStatus" role="status"></p>
          <label class="fe-label" data-el="methodWrap">観察方法<span class="fe-select"><select data-el="method">${options(methods)}</select>${icon('chevron')}</span></label>
          <label class="fe-label" data-el="directionWrap">ベンチの向き<input type="text" data-el="direction" placeholder="例：入口を向いている"></label>
          <label class="fe-label">メモ<textarea rows="2" data-el="note"></textarea></label>
        </section>
        <button class="fe-delete" data-el="delete" type="button">この記録を削除</button>
      </div>
      <footer class="fe-footer"><p role="alert" class="fe-error" data-el="error"></p><div class="fe-confirm" hidden data-el="confirm"><strong data-el="confirmText"></strong><div><button type="button" class="fe-secondary" data-el="keep">編集を続ける</button><button type="button" class="fe-danger" data-el="discard"></button></div></div>
        <button class="fe-save" type="button" data-el="save">${icon('check')}<span>記録を保存</span></button></footer>
    </div>`;
  const e = Object.fromEntries([...overlay.querySelectorAll('[data-el]')].map(el => [el.dataset.el, el]));
  for (const [value, info] of Object.entries(kinds)) {
    if (value !== 'zone' || allowZone || draft.type === 'zone') e.type.add(new Option(info.label, value));
  }
  e.type.value = draft.type;
  e.type.disabled = !fresh;
  e.date.value = draft.date || today();
  e.name.value = draft.name || '';
  e.note.value = draft.note || '';
  e.ident.value = speciesStates.includes(draft.identification) ? draft.identification : '未判定';
  e.method.value = methods.includes(draft.observationMethod) ? draft.observationMethod : '目視';
  e.direction.value = draft.direction || '';
  e.positionStatus.value = positionStates.includes(draft.positionStatus) ? draft.positionStatus : 'デモ図面で指定';
  e.id.hidden = fresh;
  e.id.textContent = draft.id || '';
  e.delete.hidden = fresh || !onDelete;

  let busy = false;
  let dirty = false;
  let confirmAction = null;
  let closed = false;
  let endEditor;
  const resultPromise = new Promise(resolve => { endEditor = resolve; });
  const overflowBefore = document.body.style.overflow;
  const setDirty = () => { dirty = true; };
  const fieldChanged = event => {
    if (![e.guideGroup,e.gallery,e.camera].includes(event.target)) setDirty();
  };
  overlay.addEventListener('input', fieldChanged);
  overlay.addEventListener('change', fieldChanged);
  attachTreeGuide({
    select: e.guideGroup, list: e.guideList, hint: e.guideTip,
    onChoose(name) {
      e.name.value = name; e.ident.value = '候補'; setDirty();
      e.guideStatus.textContent = '「'+name+'」を候補に設定しました。見た特徴をメモに残せます。';
      e.guide.open = false;
      e.guide.querySelector('summary').focus({preventScroll:true});
    }
  });

  function show() {
    if (closed) return;
    document.body.style.overflow = 'hidden';
    overlay.showModal();
    e.title.focus({preventScroll:true});
  }
  function finish(result) {
    if (closed) return;
    closed = true;
    overlay.close();
    overlay.remove();
    document.body.style.overflow = overflowBefore;
    if (priorFocus?.isConnected && priorFocus.focus) priorFocus.focus({preventScroll:true});
    endEditor(result);
  }
  function biological() { return draft.type === 'tree' || draft.type === 'organism'; }
  function refreshType() {
    const info = kinds[draft.type];
    e.title.textContent = fresh ? info.label + 'を記録' : info.label + 'の記録';
    e.kindIcon.innerHTML = icon(info.icon);
    e.nameLabel.textContent = info.name;
    e.name.placeholder = info.placeholder;
    e.identWrap.hidden = !biological();
    e.guide.hidden = draft.type !== 'tree';
    e.guide.open = false;
    e.guideStatus.textContent = '';
    e.methodWrap.hidden = draft.type !== 'organism';
    e.directionWrap.hidden = draft.type !== 'bench';
    e.note.placeholder = draft.type === 'tree' ? '幹の模様、葉のつき方、周囲の目印など' :
      draft.type === 'organism' ? '見た特徴、動き、見つけた場所など' : '周囲の目印や気づいたこと';
    refreshPosition();
  }
  function refreshPosition() {
    const points = draft.points;
    e.posLabel.textContent = points.length ? '区画 ' + [...new Set(points.map(gridCell))].join('・') : '位置は未登録';
    e.posHelp.textContent = points.length ? (draft.type === 'fence' ? points.length + '点を結んだ柵' : '図面に記録した地点') : 'あとから位置を追加できます。';
    if (draft.type === 'zone') e.posHelp.textContent = points.length >= 3 ?
      points.length + '頂点で囲んだ架空の計画・観測範囲です。' :
      '協議したい範囲を図面で囲みます。角を順番に3点以上選んでください。';
    if (draft.type === 'fence' && points.length === 1) e.posHelp.textContent = '始点のみ。終点を追加できます。';
    e.pick.textContent = points.length ? '位置を編集' : '図面で指定';
    e.pick.hidden = typeof onPick !== 'function';
    e.positionControls.hidden = !points.length;
  }
  function setBusy(value) {
    busy = value;
    for (const el of [e.save, e.close, e.delete, e.pick, e.camera, e.gallery, e.keep, e.discard, e.clearPos, e.guideGroup]) el.disabled = value;
    for (const button of e.guideList.querySelectorAll('button')) button.disabled = value;
    e.type.disabled = value || !fresh;
    overlay.setAttribute('aria-busy', String(value));
  }
  function previewPhoto(photo) {
    const viewer = document.createElement('dialog');
    viewer.className = 'fe-photo-viewer';
    viewer.setAttribute('aria-label','写真の拡大表示');
    const toolbar = document.createElement('header');
    const label = document.createElement('span');
    label.textContent = photo.name;
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '閉じる';
    close.addEventListener('click', () => viewer.close());
    toolbar.append(label,close);
    const img = new Image(); img.src = photo.dataUrl; img.alt = photo.name;
    viewer.append(toolbar,img);
    viewer.addEventListener('close', () => viewer.remove(), {once:true});
    document.body.append(viewer); viewer.showModal(); close.focus();
  }
  function refreshPhotos() {
    refreshPosition();
    e.photoCount.textContent = draft.photos.length ? draft.photos.length + '枚' : '';
    e.photos.replaceChildren();
    e.photos.hidden = !draft.photos.length;
    draft.photos.forEach((photo,index) => {
      const item = document.createElement('div'); item.className = 'fe-photo';
      const thumb = document.createElement('button'); thumb.type='button'; thumb.className='fe-thumb';
      thumb.setAttribute('aria-label',photo.name+'を拡大');
      const image = new Image(); image.alt=photo.name; image.src=photo.dataUrl;
      thumb.append(image); thumb.onclick = () => { if (!busy) previewPhoto(photo); };
      const remove = document.createElement('button'); remove.type='button'; remove.className='fe-photo-remove';
      remove.setAttribute('aria-label',photo.name+'を記録から外す'); remove.innerHTML=icon('close');
      remove.onclick=()=>{ if(busy)return; draft.photos.splice(index,1); setDirty(); refreshPhotos(); };
      item.append(thumb,remove); e.photos.append(item);
    });
  }
  function closeConfirm() {
    confirmAction = null; e.confirm.hidden=true; e.save.hidden=false;
  }
  function askConfirm(action) {
    if (busy) return;
    if (action === 'close' && !dirty) return finish('cancelled');
    confirmAction=action; e.confirm.hidden=false; e.save.hidden=true;
    e.confirmText.textContent = action==='delete' ? 'この記録と添付写真を削除しますか？' : '入力した内容を破棄して閉じますか？';
    e.discard.textContent = action==='delete' ? '削除する' : '破棄して閉じる';
    e.keep.focus();
  }
  e.keep.onclick = closeConfirm;
  e.close.onclick = () => askConfirm('close');
  e.delete.onclick = () => askConfirm('delete');
  overlay.addEventListener('cancel', event=>{ event.preventDefault(); if(confirmAction)closeConfirm(); else askConfirm('close'); });
  e.discard.onclick = async () => {
    if (busy) return;
    if (confirmAction==='close') return finish('cancelled');
    if (confirmAction!=='delete') return;
    setBusy(true);
    try { await onDelete(draft); finish('deleted'); }
    catch (err) { closeConfirm(); e.error.textContent=err?.message || '削除できませんでした。'; }
    finally { if(!closed) setBusy(false); }
  };
  e.type.onchange=()=>{
    const next=e.type.value;
    if(!['fence','zone'].includes(next) && draft.points.length>1) {
      e.type.value=draft.type; e.error.textContent='種類を変えるには、先に「位置を外す」を押してください。'; return;
    }
    draft.type=next; e.error.textContent=''; refreshType();
  };
  e.pick.onclick = async () => {
    if (busy || !onPick) return;
    const scrollTop=e.scroll.scrollTop;
    overlay.close(); document.body.style.overflow=overflowBefore;
    try {
      const points=await onPick(draft.points.map(point=>({...point})),['fence','zone'].includes(draft.type),draft.type==='zone');
      if(Array.isArray(points)) {draft.points=points; e.photoStatus.textContent=''; setDirty(); refreshPosition();}
    } catch(err) { e.error.textContent=err?.message || '位置を記録できませんでした。'; }
    finally { show(); e.scroll.scrollTop=scrollTop; e.pick.focus({preventScroll:true}); }
  };
  e.clearPos.onclick=()=>{ if(!busy){draft.points=[];e.photoStatus.textContent='';e.positionStatus.value='デモ図面で指定';setDirty();refreshPosition();} };
  async function addPhotos(input) {
    if(busy || !input.files?.length)return;
    const files=Array.from(input.files); input.value='';
    setBusy(true); const errors=[];
    for(const [i,file] of files.entries()) {
      e.photoStatus.textContent='写真を準備中　'+(i+1)+' / '+files.length;
      try {
        const photo=await preparePhoto(file);
        draft.photos.push(photo); setDirty();
      }
      catch(err) { errors.push(file.name+'　'+(err?.message || '写真を追加できませんでした。')); }
    }
    refreshPhotos(); setBusy(false); e.photoStatus.textContent=errors.join('\n');
   
  }
  e.camera.onchange=()=>addPhotos(e.camera);
  e.gallery.onchange=()=>addPhotos(e.gallery);
  e.save.onclick=async()=>{
    if(busy || confirmAction)return;
    if(draft.type==='zone' && !isValidZone(draft.points)){
      e.error.textContent='区画の外周を順番に、重なり合わない3点以上で囲んでください。'; e.pick.focus(); return;
    }
    if(draft.type==='fence' && draft.points.length===1){e.error.textContent='柵の始点と終点を図面で指定してください。位置を外すと、あとから記入できます。';e.pick.focus();return;}
    if(!e.date.value){e.error.textContent='記録日を入力してください。';e.date.focus();return;}
    const data={...draft,name:e.name.value.trim(),note:e.note.value.trim(),date:e.date.value,
      positionStatus:draft.points.length?e.positionStatus.value:'場所未特定',identification:biological()?e.ident.value:'',
      direction:draft.type==='bench'?e.direction.value.trim():'',observationMethod:draft.type==='organism'?e.method.value:''};
    e.error.textContent='';setBusy(true);e.save.querySelector('span').textContent='保存中…';
    try{await onSave(data); finish('saved');}
    catch(err){e.error.textContent=err?.message || '記録を保存できませんでした。';}
    finally{if(!closed){setBusy(false);e.save.querySelector('span').textContent='記録を保存';}}
  };
  refreshType(); refreshPhotos(); document.body.append(overlay); show();
  return resultPromise;
}
