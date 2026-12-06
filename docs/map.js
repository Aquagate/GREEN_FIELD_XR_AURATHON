const NS = 'http://www.w3.org/2000/svg';
// Fictional local drawing: 10 px = 1 virtual metre, x rightward and y downward.
// Normalised record positions deliberately have no geographic conversion.
const WIDTH = 1040;
const HEIGHT = 760;

const files = {
  plan: 'map-plan.svg',
  elevation: 'map-elevation.svg',
  photo: 'map-canopy.svg',
};
const sourceText = {
  plan: '平面図（合成・架空の緑地）',
  elevation: '相対高さ 0〜8 m（合成・仮想設定）',
  photo: '樹冠イメージ（合成・撮影画像ではない）',
};
const typeColors = {
  tree: '#467854', organism: '#ac7046', bench: '#706789', fence: '#706789', other: '#706789', zone: '#246c70',
};

const within = (value, min, max) => Math.max(min, Math.min(max, value));
const isInside = point => point && Number.isFinite(point.x) && Number.isFinite(point.y)
  && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;

export function gridCell(point) {
  if (!isInside(point)) return '';
  const col = Math.min(3, Math.floor(point.x * 4));
  const row = Math.min(3, Math.floor(point.y * 4)) + 1;
  return 'ABCD'[col] + row;
}

function svg(tag, attrs = {}) {
  const element = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  return element;
}

function tag(name, className) {
  const el = document.createElement(name);
  el.className = className;
  return el;
}

function asset(name) {
  return new URL('assets/' + name, import.meta.url).href;
}

function loadStyle() {
  if (document.querySelector('link[data-fieldmap]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = asset('map.css');
  link.dataset.fieldmap = 'true';
  document.head.append(link);
}

export function createMap(container, { onTap = () => {}, onSelect = () => {} } = {}) {
  loadStyle();
  const view = tag('div', 'fm-viewport');
  const canvas = svg('svg', { class: 'fm-canvas', tabindex: '0', role: 'group',
    'aria-label': 'こもれび再生緑地の合成図。架空の104×76メートルの範囲で、xは右、yは下。矢印キーで移動、プラス・マイナスで拡大縮小、Enterで中央を選択。' });
  const backgroundLayer = svg('g');
  const backdrop = svg('image', { x: 0, y: 0, width: WIDTH, height: HEIGHT, preserveAspectRatio: 'none' });
  backgroundLayer.append(backdrop);
  const zoneLayer = svg('g');
  const fenceLayer = svg('g');
  const marks = svg('g');
  const draftLayer = svg('g', { 'pointer-events': 'none' });
  const axes = svg('g', { class: 'fm-axes', 'aria-hidden': 'true' });
  canvas.append(backgroundLayer, zoneLayer, axes, fenceLayer, marks, draftLayer);
  const north = tag('div', 'fm-north fm-hud');
  north.setAttribute('aria-label', '仮想図の上が北。実際の方角とは対応しません。');
  north.title = '仮想図の北';
  north.innerHTML = 'N<svg aria-hidden="true" viewBox="0 0 20 30"><path d="M10 1L2 26L10 21L18 26Z" fill="#f4f7e8" stroke="currentColor" stroke-width="1.3"/><path d="M10 2L2 26L10 21Z" fill="currentColor"/></svg>';
  const scale = tag('div', 'fm-scale fm-hud');
  const scaleText = document.createElement('span');
  const scaleLine = document.createElement('i');
  scale.append(scaleText, scaleLine);
  const elevationKey = tag('div', 'fm-elev-key fm-hud');
  const keyTitle = document.createElement('strong');
  keyTitle.textContent = '相対高さ（仮想 m）';
  const swatches = tag('div','fm-elev-bands');
  const bandColors = ['#f5f8ef','#e8f0d8','#dce8c5','#c7dcb1','#b1ce9d','#92ba84','#70a16a','#497d51'];
  const bandLabels = ['0–1','1–2','2–3','3–4','4–5','5–6','6–7','7–8'];
  bandColors.forEach((color,index) => {
    const band = document.createElement('i');
    band.style.backgroundColor = color;
    band.title = bandLabels[index]+' m';
    swatches.append(band);
  });
  const keyLimits = tag('div','fm-elev-limits');
  keyLimits.innerHTML = '<span>0</span><span>4</span><span>8</span>';
  elevationKey.setAttribute('aria-label','架空地形の相対高さ。淡い色は南側の0メートル、濃い緑は北側の8メートル。実測値ではありません。');
  elevationKey.append(keyTitle,swatches,keyLimits);
  const source = tag('div', 'fm-source fm-hud');
  const sourceName = document.createTextNode('');
  source.append(sourceName);
  source.style.maxWidth = 'calc(100% - 100px)';
  source.style.textAlign = 'right';
  view.append(canvas, north, scale, elevationKey, source);
  container.replaceChildren(view);

  let width = 1;
  let height = 1;
  let center = { x: WIDTH / 2, y: HEIGHT / 2 };
  let zoom = 1;
  let factor = 1;
  let records = [];
  let draft = [];
  let draftIsZone = false;
  let initiallyFitted = false;
  const pointers = new Map();
  let gesture;
  let raf = 0;

  const isPicking = () => Boolean(view.closest('.picking'));
  const world = ({ x, y }) => ({ x: (x - width / 2) / factor + center.x, y: (y - height / 2) / factor + center.y });
  const screen = (x, y) => ({ x: (x - center.x) * factor + width / 2, y: (y - center.y) * factor + height / 2 });
  const markerPoint = point => screen(point.x * WIDTH, point.y * HEIGHT);
  const fitFactor = () => Math.min(width / WIDTH, height / HEIGHT);
  const startFactor = () => Math.max(width / WIDTH, height / HEIGHT);
  const setFactor = () => { factor = Math.max(.0001, startFactor() * zoom); };

  function boundCenter() {
    const halfW = width / (2 * factor);
    const halfH = height / (2 * factor);
    center.x = halfW >= WIDTH / 2 ? WIDTH / 2 : within(center.x, halfW, WIDTH - halfW);
    center.y = halfH >= HEIGHT / 2 ? HEIGHT / 2 : within(center.y, halfH, HEIGHT - halfH);
  }

  function queue() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; paint(); });
  }

  function label(group, x, y, value, attrs = {}) {
    const el = svg('text', { x, y, ...attrs });
    el.textContent = value;
    group.append(el);
    return el;
  }

  function frame() {
    const f = document.createDocumentFragment();
    for (let col = 0; col < 4; col++) {
      const x = screen((col + .5) * WIDTH / 4, 0).x;
      if (x > 40 && x < width - 30) label(f, x, 14, 'ABCD'[col]);
    }
    for (let row = 0; row < 4; row++) {
      const y = screen(0, (row + .5) * HEIGHT / 4).y;
      if (y > 57 && y < height - 38) label(f, 10, y, String(row + 1));
    }
    axes.replaceChildren(f);
  }

  function drawRecords() {
    const pins = document.createDocumentFragment();
    const lines = document.createDocumentFragment();
    const zones = document.createDocumentFragment();
    for (const record of records) {
      if (!record || !Array.isArray(record.points)) continue;
      const coords = record.points.filter(isInside).map(markerPoint);
      if (!coords.length) continue;
      const color = typeColors[record.type] || typeColors.other;
      const code = String(record.code || record.id);
      if (coords.length > 1) {
        const list = coords.map(p => p.x + ',' + p.y).join(' ');
        const route = svg('g', { class:'fm-record-line', 'data-record': record.id });
        const isZone = record.type === 'zone';
        const shape = isZone ? 'polygon' : 'polyline';
        // Keep the interior available for tapping new trees and other field records.
        route.append(svg(shape, { points: list, fill:isZone ? color : 'none', 'fill-opacity':.16, stroke:'transparent', 'stroke-width':16, 'pointer-events':'stroke' }));
        route.append(svg(shape, { points: list, fill:'none', stroke:'#fff', 'stroke-width':5, 'pointer-events':'none' }));
        route.append(svg(shape, { points: list, fill:'none', stroke:color, 'stroke-width':2.7, 'stroke-linejoin':'round', 'stroke-dasharray':'6 2', 'pointer-events':'none' }));
        for (const p of coords.slice(1)) route.append(svg('circle',{cx:p.x,cy:p.y,r:3.2,fill:color,stroke:'white','stroke-width':1}));
        (isZone ? zones : lines).append(route);
      }
      const p = coords[0];
      if (p.x < -65 || p.x > width+65 || p.y < -42 || p.y > height+42) continue;
      const title = record.name ? code + ' ' + record.name : code;
      const pin = svg('g', { class:'fm-mark', transform:'translate(' + p.x + ' ' + p.y + ')', role:'button', tabindex:'0', 'aria-label':title, 'data-record':record.id });
      const tip = svg('title'); tip.textContent = title;
      const equipmentSymbols = {
        bench: 'M1 4H12V7H1Z M0 9H13 M2 9V12 M11 9V12',
        zone: 'M1 4L6 1L12 4L10 12L2 10Z',
        fence: 'M1 2V12 M6.5 2V12 M12 2V12 M1 5H12 M1 9H12',
        other: 'M2 4L6.5 1L11 4V10L6.5 13L2 10Z',
      };
      const symbolPath = equipmentSymbols[record.type];
      const w = Math.min(120, Math.max(42, code.length * 8 + 13) + (symbolPath ? 17 : 0));
      pin.append(
        tip,
        svg('rect', { x:-w/2-2, y:-34, width:w+4, height:45, fill:'transparent' }),
        svg('path', { d:'M-4 -7 L0 0 L4 -7', fill:color, stroke:'#fafbf3', 'stroke-width':1 }),
        svg('rect', { class:'fm-outline', x:-w/2, y:-27, width:w, height:20, rx:7, fill:color, stroke:'white', 'stroke-width':1.5 }),
      );
      if (symbolPath) pin.append(svg('path', {
        d:symbolPath, transform:'translate('+(-w/2+5)+' -25)', fill:'none',
        stroke:'white','stroke-width':1.3,'stroke-linecap':'round','stroke-linejoin':'round','pointer-events':'none'
      }));
      label(pin, symbolPath ? 8 : 0, -13, code.length > 11 ? code.slice(0, 9)+'…' : code, { 'text-anchor':'middle', fill:'#fff' });
      pins.append(pin);
    }
    marks.replaceChildren(pins);
    zoneLayer.replaceChildren(zones);
    fenceLayer.replaceChildren(lines);
  }

  function drawDraft() {
    const fragment = document.createDocumentFragment();
    const pts = draft.filter(isInside).map(markerPoint);
    if (pts.length > 1) {
      const enclose = draftIsZone && pts.length >= 3;
      fragment.append(svg(enclose ? 'polygon' : 'polyline', { points:pts.map(p=>p.x+','+p.y).join(' '), fill:enclose ? '#c55c33' : 'none', 'fill-opacity':.14, stroke:'#c55c33', 'stroke-width':3, 'stroke-dasharray':'7 4' }));
    }
    pts.forEach((p,index) => {
      fragment.append(svg('circle', {cx:p.x,cy:p.y,r:12,fill:'#ce7047','fill-opacity':.3,stroke:'#fff','stroke-width':1.8}));
      fragment.append(svg('circle', {cx:p.x,cy:p.y,r:5.8,fill:'#b8532b',stroke:'#fff','stroke-width':2}));
      if (pts.length>1) label(fragment,p.x+11,p.y-8,String(index+1),{fill:'#66331e','font-weight':750,'font-size':13,'paint-order':'stroke',stroke:'#fff','stroke-width':3});
    });
    draftLayer.replaceChildren(fragment);
  }

  function paint() {
    const origin = screen(0, 0);
    backgroundLayer.setAttribute('transform','translate('+origin.x+' '+origin.y+') scale('+factor+')');
    const metres = [1,2,5,10,20,50].filter(n => n*10*factor <= 82).pop() || 1;
    scaleText.textContent = '仮想 '+metres+' m';
    scaleLine.style.width = (metres*10*factor)+'px';
    frame();
    drawRecords();
    drawDraft();
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width;
    height = rect.height;
    canvas.setAttribute('viewBox','0 0 '+width+' '+height);
    zoom = initiallyFitted ? Math.max(fitFactor()/startFactor(),zoom) : fitFactor()/startFactor();
    initiallyFitted = true;
    setFactor(); boundCenter(); queue();
  }

  function changeZoom(multiplier, anchor = { x:width/2, y:height/2 }) {
    if (!Number.isFinite(multiplier) || multiplier<=0) return;
    const here = world(anchor);
    zoom = within(zoom*multiplier,fitFactor()/startFactor(),8);
    setFactor();
    center = { x:here.x-(anchor.x-width/2)/factor, y:here.y-(anchor.y-height/2)/factor };
    boundCenter(); queue();
  }

  function eventPoint(e) {
    const rect=canvas.getBoundingClientRect();
    return { x:e.clientX-rect.left, y:e.clientY-rect.top };
  }
  const pairStats = (a,b) => ({d:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),m:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}});
  function startPinch(){
    const [a,b]=pointers.values();
    const {d,m}=pairStats(a,b);
    gesture={kind:'pinch', initialDist:d, initialZoom:zoom, anchor:world(m), moved:true};
  }
  function pick(screenPoint, recordId) {
    if (recordId && !isPicking()) { onSelect(recordId); return; }
    const p=world(screenPoint);
    const norm={x:p.x / WIDTH,y:p.y / HEIGHT};
    if (isInside(norm)) onTap(norm);
  }
  const POINTER_SLOP=5;
  canvas.addEventListener('pointerdown',e=>{
    if (e.pointerType==='mouse' && e.button!==0) return;
    e.preventDefault();
    const p=eventPoint(e);
    pointers.set(e.pointerId,p);
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size>=2) { startPinch(); return; }
    gesture={kind:'pan', start:p, base:{...center}, moved:false, recordId:e.target.closest('[data-record]')?.dataset.record};
  });
  canvas.addEventListener('pointermove',e=>{
    if (!pointers.has(e.pointerId)) return;
    const p=eventPoint(e);
    pointers.set(e.pointerId,p);
    if (pointers.size>=2 && gesture?.kind==='pinch') {
      const [a,b]=pointers.values();
      const {d,m}=pairStats(a,b);
      zoom = within(gesture.initialZoom*d/gesture.initialDist,fitFactor()/startFactor(),8);
      setFactor();
      center={ x:gesture.anchor.x-(m.x-width/2)/factor,y:gesture.anchor.y-(m.y-height/2)/factor };
    } else if (gesture?.kind==='pan'){
      const dx=p.x-gesture.start.x, dy=p.y-gesture.start.y;
      if (Math.hypot(dx,dy)>=POINTER_SLOP) gesture.moved=true;
      if (!gesture.moved) return;
      center={x:gesture.base.x-dx/factor,y:gesture.base.y-dy/factor};
    }
    boundCenter(); queue();
  });
  function endPointer(e, cancelled){
    if (!pointers.has(e.pointerId)) return;
    const action=gesture;
    pointers.delete(e.pointerId);
    if (pointers.size>=2){startPinch();return;}
    if (pointers.size===1){
      gesture={kind:'pan',start:[...pointers.values()][0],base:{...center},moved:true};
    } else {
      gesture=null;
      if (!cancelled && action?.kind==='pan' && !action.moved) {
        const end=eventPoint(e);
        if (Math.hypot(end.x-action.start.x,end.y-action.start.y)<POINTER_SLOP) pick(end,action.recordId);
      }
    }
  }
  canvas.addEventListener('pointerup',e=>endPointer(e,false));
  canvas.addEventListener('pointercancel',e=>endPointer(e,true));
  canvas.addEventListener('lostpointercapture',e=>endPointer(e,true));
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    const d=e.deltaY*(e.deltaMode===1?16:1);
    changeZoom(Math.exp(-Math.max(-180,Math.min(180,d)) *.0025),eventPoint(e));
  },{passive:false});
  canvas.addEventListener('keydown',e=>{
    if (e.key==='Enter' || e.key===' '){
      e.preventDefault();pick({x:width/2,y:height/2},e.target.closest('[data-record]')?.dataset.record);return;
    }
    if (e.key==='+'||e.key==='='){e.preventDefault();changeZoom(1.4);return;}
    if (e.key==='-'){e.preventDefault();changeZoom(1/1.4);return;}
    const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if (moves[e.key]){e.preventDefault();const [dx,dy]=moves[e.key];center.x+=dx*36/factor;center.y+=dy*36/factor;boundCenter();queue();}
  });
  const observer=new ResizeObserver(resize);
  observer.observe(view);

  function setLayer(layer) {
    if (!Object.hasOwn(files,layer)) return;
    backdrop.setAttribute('href',asset(files[layer]));
    view.dataset.layer=layer;
    sourceName.textContent=sourceText[layer];
    backdrop.setAttribute('aria-label',sourceText[layer]);
  }
  setLayer('plan');
  resize();
  return {
    setLayer,
    setRecords(value){records=Array.isArray(value)?value:[];queue();},
    setDraft(value, isZone = false){draft=Array.isArray(value)?value:[];draftIsZone=isZone;queue();},
    zoomBy:changeZoom,
    reset(){center={x:WIDTH/2,y:HEIGHT/2};zoom=fitFactor()/startFactor();setFactor();boundCenter();queue();},
    focus(points){
      const pts=(Array.isArray(points)?points:[]).filter(isInside);
      if(!pts.length)return;
      const xx=pts.map(p=>p.x*WIDTH), yy=pts.map(p=>p.y*HEIGHT);
      const minX=Math.min(...xx), maxX=Math.max(...xx), minY=Math.min(...yy), maxY=Math.max(...yy);
      const best=Math.min(width/Math.max(120,(maxX-minX)*1.4),height/Math.max(100,(maxY-minY)*1.4))/startFactor();
      zoom=within(best,fitFactor()/startFactor(),Math.max(zoom,2));
      center={x:(maxX+minX)/2,y:(maxY+minY)/2};setFactor();boundCenter();queue();
    },
    destroy(){observer.disconnect();cancelAnimationFrame(raf);view.remove();},
  };
}
