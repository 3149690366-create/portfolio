let pairs=[], bursts=[], byId={}, trash=[];
let exifPending=false;
let undoStack=[];
let selected=new Set();
const store={
  get(k,d){ try{ const v=localStorage.getItem('cc-demo-'+k); return v==null?d:JSON.parse(v); }catch(e){ return d; } },
  set(k,v){ try{ localStorage.setItem('cc-demo-'+k,JSON.stringify(v)); }catch(e){} }
};
const welcomeLetter=document.getElementById('welcomeLetter');
const skipWelcomeLetter=document.getElementById('skipWelcomeLetter');
function openWelcomeLetter(){
  skipWelcomeLetter.checked=store.get('jr_skip_welcome_letter',false);
  if(!welcomeLetter.open)welcomeLetter.showModal();
}
welcomeLetter.addEventListener('close',()=>store.set('jr_skip_welcome_letter',skipWelcomeLetter.checked));
function setTheme(mode){
  themePreference=mode;
  try{localStorage.setItem('cc-demo-jr_theme',mode);}catch(e){}
  applyTheme();
}
document.getElementById('themeMode').value=themePreference;
const toolMore=document.getElementById('toolMore');
function closeMore(focusTrigger=false){
  toolMore.open=false;
  if(focusTrigger)toolMore.querySelector('summary').focus();
}
document.addEventListener('click',event=>{
  if(toolMore.open&&!toolMore.contains(event.target))closeMore();
});
let favs=new Set();
let sessionDeleted=[];         // 本次会话已删记录（供导出清单）
let focusId=null;            // 键盘焦点当前片
let pickAnchor=null, rangeBase=null;
let visibleOrder=[];           // 当前网格按显示顺序排列的照片 ID
const htmlEntities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
function esc(value){return String(value??'').replace(/[&<>"']/g,ch=>htmlEntities[ch]);}
function setUndo(disabled){document.querySelectorAll('.btn-undo').forEach(b=>b.disabled=disabled);}

let viewLarge=false;
function toggleView(){
  viewLarge=!viewLarge;
  document.getElementById('body').classList.toggle('view-large',viewLarge);
  document.getElementById('viewBtn').textContent=viewLarge?'小图看看':'大图看看';
}
let lbList=[], lbIdx=0, lbTrash=false;
let lbScale=1, lbX=0, lbY=0, lbDrag=null, lbZoomBound=false;
function applyLbTransform(){ const img=document.getElementById('lbImg'); if(img)img.style.transform=`translate(${lbX}px,${lbY}px) scale(${lbScale})`; }
function resetLbZoom(){ lbScale=1; lbX=0; lbY=0; applyLbTransform(); }
function bindLbZoom(){
  if(lbZoomBound)return; lbZoomBound=true;
  const img=document.getElementById('lbImg');
  img.onload=()=>{ img.style.display='block'; document.getElementById('lbPreviewStatus').hidden=true; };
  img.onerror=()=>{
    if(!tryNextPreview(img))showLbStatus('暂时无法预览这张照片');
  };
  img.addEventListener('wheel',e=>{ e.preventDefault();
    const f=e.deltaY<0?1.15:0.87;
    lbScale=Math.min(4,Math.max(1,lbScale*f));
    if(lbScale===1){lbX=0;lbY=0;}
    applyLbTransform();
  },{passive:false});
  img.addEventListener('mousedown',e=>{ e.preventDefault(); lbDrag={x:e.clientX-lbX,y:e.clientY-lbY}; img.classList.add('dragging'); });
  window.addEventListener('mousemove',e=>{ if(!lbDrag)return; lbX=e.clientX-lbDrag.x; lbY=e.clientY-lbDrag.y; applyLbTransform(); });
  window.addEventListener('mouseup',()=>{ lbDrag=null; img.classList.remove('dragging'); });
  img.addEventListener('dblclick',()=>resetLbZoom());
}
let compareGroups=[], compareFirst=0, compareLast=0;
const compareTimeFormat=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function openCompare(id){
  compareGroups=bursts.map(ids=>ids.filter(photoId=>byId[photoId]&&matchFilter(byId[photoId])))
    .filter(group=>group.length)
    .sort((a,b)=>compareShootTime(byId[a[0]],byId[b[0]]));
  compareFirst=compareLast=compareGroups.findIndex(group=>group.includes(id));
  if(compareFirst<0)return;
  document.getElementById('compareView').classList.add('show');
  document.querySelector('#compareView .tv-body').scrollTop=0;
  renderCompare();
  focusCard(id);
  document.getElementById('cmpGrid').focus({preventScroll:true});
}
function compareNeighbor(direction){
  const start=direction<0?compareFirst:compareLast;
  for(let i=start+direction;i>=0&&i<compareGroups.length;i+=direction){
    if(compareGroups[i].some(id=>byId[id]))return i;
  }
  return -1;
}
function addCompareGroup(direction){
  const neighbor=compareNeighbor(direction);
  if(neighbor<0)return;
  if(direction<0)compareFirst=neighbor; else compareLast=neighbor;
  renderCompare();
}
function renderCompare(){
  const groups=compareGroups.slice(compareFirst,compareLast+1)
    .map(ids=>ids.map(id=>byId[id]).filter(Boolean)).filter(group=>group.length);
  if(!groups.length){ closeCompare(); return; }
  const count=groups.reduce((total,group)=>total+group.length,0);
  document.getElementById('cmpTitle').textContent=`并排比较 · ${count} 张`;
  document.getElementById('cmpPrev').disabled=compareNeighbor(-1)<0;
  document.getElementById('cmpNext').disabled=compareNeighbor(1)<0;
  document.getElementById('cmpGrid').innerHTML=groups.map(group=>{
    const taken=group[0].shootTs;
    const label=taken?compareTimeFormat.format(taken*1000):'拍摄时间未知';
    const heading=groups.length>1?`<h4>${label} · ${group.length} 张</h4>`:'';
    return `<section class="cmp-group">${heading}<div class="cmp-grid">${group.map(rec=>card(rec)).join('')}</div></section>`;
  }).join('');
  setupLazy(); syncPickBoxes();
}
function closeCompare(){
  compareGroups=[];
  if(!document.getElementById('compareView').classList.contains('show'))return;
  document.getElementById('compareView').classList.remove('show');
  document.getElementById('body').focus({preventScroll:true});
  setupLazy();
}
function visibleIds(){ return visibleOrder.slice(); }
function previewIds(){
  if(document.getElementById('compareView').classList.contains('show')){
    return [...document.querySelectorAll('#cmpGrid .card')].map(card=>card.dataset.id);
  }
  return visibleIds();
}
function openLightbox(id, fromTrash=false){
  lbTrash=fromTrash;
  lbList=fromTrash?trash.map(e=>e.id):previewIds();
  if(!lbList.includes(id))lbList=[id];
  lbIdx=lbList.indexOf(id);
  bindLbZoom();
  const lb=document.getElementById('lightbox');
  lb.classList.toggle('trash-preview',lbTrash);
  lb.classList.add('show');
  renderLb();
  lb.querySelector('.lb-close').focus({preventScroll:true});
}
function closeLightbox(){
  if(!document.getElementById('lightbox').classList.contains('show'))return;
  document.getElementById('lightbox').classList.remove('show');
  if(lbTrash){
    document.querySelector('#trashView .tv-close').focus({preventScroll:true});
    return;
  }
  const id=lbList[lbIdx];
  if(byId[id])focusCard(id);
  photoScope().focus({preventScroll:true});
}
function showLbStatus(message){
  document.getElementById('lbImg').style.display='none';
  const status=document.getElementById('lbPreviewStatus');
  status.textContent=message; status.hidden=false;
}
function loadLbImage(url,fallback=''){
  const img=document.getElementById('lbImg');
  resetLbZoom();
  img.removeAttribute('src');
  showLbStatus('正在加载预览…');
  img.dataset.nextPreview=fallback;
  jrWeb.image(img,url);
}
function renderLb(){
  const lb=document.getElementById('lightbox');
  lb.classList.toggle('empty-preview',!lbList.length);
  if(!lbList.length){
    document.getElementById('lbImg').removeAttribute('src');
    showLbStatus('当前没有可预览的照片');
    return;
  }
  const id=lbList[lbIdx];
  if(lbTrash){
    const photo=trash.find(item=>item.id===id);
    if(!photo){ closeLightbox(); return; }
    document.getElementById('lbName').textContent=photo.rel;
    document.getElementById('lbParams').textContent=photo.orig;
    const [url,fallback]=trashPreviewUrls(photo,'full');
    loadLbImage(url,fallback);
    return;
  }
  const rec=byId[id];
  if(!rec){ closeLightbox(); return; }
  document.getElementById('lbName').textContent=rec.folder?rec.folder+' / '+rec.stem:rec.stem;
  document.getElementById('lbBadges').innerHTML=fmtBadges(rec);
  document.getElementById('lbParams').textContent=paramsText(rec);
  const st=selState[id]||{};
  const g=st.grade||'';
  document.getElementById('lbGrade').innerHTML=['A','B','C'].map(x=>`<button class="lg${g===x?' on':''}" onclick="setGrade('${id}','${x}')">${x}</button>`).join('')
    +`<button class="lg clear" onclick="setGrade('${id}','')">清分级</button>`;
  const note=st.note||'';
  document.getElementById('lbNote').innerHTML=note
    ? `<span>✎ ${esc(note)}</span><button class="lg" onclick="editNote('${id}')">改备注</button>`
    : `<button class="lg" onclick="editNote('${id}')">加备注</button>`;
  loadLbImage('/api/full?id='+encodeURIComponent(id));
  const hasRaw=!!(rec.nef||rec.cr3||rec.raw);
  const rawBtn=document.getElementById('lbRawBtn');
  rawBtn.disabled=!hasRaw; rawBtn.textContent=hasRaw?'删 RAW':'没RAW';
  const jpgBtn=document.getElementById('lbJpgBtn');
  const bothBtn=document.getElementById('lbBothBtn');
  jpgBtn.disabled=!rec.jpg;
  bothBtn.disabled=!(rec.jpg||hasRaw);
}
function stepLb(d){ if(!lbList.length)return; lbIdx=(lbIdx+d+lbList.length)%lbList.length; renderLb(); }
async function lbDelete(target){
  if(lbTrash)return;
  const stem=lbList[lbIdx]; if(!stem)return;
  const btn=document.querySelector('.lb-acts .'+(target==='jpg'?'dj':target==='raw'?'dr':'db'));
  await doDeleteOne(stem,target,btn);
  refreshLightbox(stem);
}
function refreshLightbox(stem){
  lbList=previewIds();
  const current=lbList.indexOf(stem);
  lbIdx=current>=0?current:Math.max(0,Math.min(lbIdx,lbList.length-1));
  renderLb();
}

async function loadState(dir){
  try{
    await pendingSave;
    const r=await jrWeb.request('/api/state?dir='+encodeURIComponent(dir));
    const d=await r.json();
    return d.items||{};
  }catch(e){ return {}; }
}
function saveState(){
  const body=JSON.stringify({root:scannedDir,items:selState});
  pendingSave=pendingSave.then(()=>jrWeb.request('/api/state',{method:'POST',
    headers:{'Content-Type':'application/json'},body})).catch(()=>{});
}
async function fetchScan(dir, retries=4, reload=false, readyOnly=false){
  for(let i=0;i<=retries;i++){
    try{
      const r=await jrWeb.request('/api/scan?dir='+encodeURIComponent(dir)+(reload?'&reload=1':'')+(readyOnly?'&readyOnly=1':''));
      if(!r.ok) throw new Error('HTTP '+r.status);
      return await r.json();
    }catch(e){
      if(i===retries) throw e;
      await new Promise(res=>setTimeout(res,1500));
    }
  }
}
let scanId=0, scannedDir='', exifTimer=null;
async function doScan(btn){
  const id=++scanId;
  clearTimeout(exifTimer);
  closeCompare();
  closeLightbox();
  const dir=jrWeb.directory();
  store.set('jr_dir',dir);
  let orig='';
  if(btn){ orig=btn.textContent; btn.disabled=true; btn.textContent='掌柜正在清点相册…'; }
  try{
    const d=await fetchScan(dir,4,true);
    const state=await loadState(dir);
    if(id!==scanId)return;
    scannedDir=dir;
    selState=state;
    favs=new Set(Object.keys(state).filter(key=>state[key]?.fav));
    pairs=d.pairs; bursts=d.bursts; byId=Object.fromEntries(pairs.map(r=>[r.id,r]));
    selected.clear(); focusId=null; pickAnchor=null; rangeBase=null; exifPending=!!d.exifPending;
    render(); refreshTrashCount(); refreshBatch();
    if(d.error) document.getElementById('statsTxt').textContent=d.error;
    if(exifPending) scheduleExifPoll(dir,id);
  }catch(e){
    if(id===scanId)document.getElementById('statsTxt').textContent='哎呀，铺子没翻到相册：'+e.message;
  }finally{
    if(btn){ btn.disabled=false; btn.textContent=orig; }
  }
}
function scheduleExifPoll(dir,id){
  exifTimer=setTimeout(()=>pollExif(dir,id),1500);
}
async function pollExif(dir,id){
  if(id!==scanId)return;
  try{
    const d=await fetchScan(dir,0,false,true);
    if(id!==scanId)return;
    exifPending=!!d.exifPending;
    if(d.exifPending){
      scheduleExifPoll(dir,id);
    }else{
      pairs=d.pairs; bursts=d.bursts; byId=Object.fromEntries(pairs.map(r=>[r.id,r]));
      render();
    }
  }catch(e){ if(id===scanId)scheduleExifPoll(dir,id); }
}
async function populateDirs(){
  const sel=document.getElementById('dirSel');
  try{
    const r=await jrWeb.request('/api/drives'); const d=await r.json();
    const opts=[];
    (d.cards||[]).forEach(c=>{
      opts.push({v:c.dcim,label:`${c.drive} DCIM（全部子目录）`});
      (c.subdirs||[]).forEach(s=>opts.push({v:s,label:`${c.drive}   ${s}`}));
    });
    sel.innerHTML=opts.map(o=>`<option value="${o.v}">${o.label}</option>`).join('');
    const cur=document.getElementById('dir').value;
    if(opts.some(o=>o.v===cur))sel.value=cur;
  }catch(e){}
}
function pickDir(v){ if(!v)return; document.getElementById('dir').value=v; doScan(); }
function applyManualDir(){ const v=document.getElementById('dirManual').value.trim(); if(!v)return; document.getElementById('dir').value=v; doScan(); }
function fmtSize(n){if(!n)return'';if(n<1024)return n+'B';if(n<1048576)return (n/1024).toFixed(1)+'KB';return (n/1048576).toFixed(2)+'MB';}
function fmtBadges(rec){
  let h='';
  if(rec.jpg)h+='<span class="b jpg">JPG</span>';
  if(rec.nef)h+='<span class="b raw">NEF</span>';
  if(rec.cr3)h+='<span class="b raw">CR3</span>';
  if(rec.raw)h+='<span class="b raw">RAW</span>';
  if(rec.broken)h+=`<span class="b broken" title="${rec.brokenWhy||'预览不可用'}">坏片</span>`;
  return h;
}
function fmtShutter(s){
  if(s==null||isNaN(s))return'';
  if(s>=1)return s.toFixed(1)+'s';
  return '1/'+Math.round(1/s);
}
function paramsText(r){
  const p=[];
  if(r.fnum) p.push('f/'+r.fnum);
  if(r.shutter!=null&&!isNaN(r.shutter)) p.push(fmtShutter(r.shutter));
  if(r.iso) p.push('ISO '+r.iso);
  if(r.focal) p.push(r.focal+'mm');
  return p.join(' · ');
}
function thumbErr(img){ const d=document.createElement('div'); d.className='ph'; d.textContent='暂时无法预览'; d.onclick=img.onclick; img.replaceWith(d); }
function card(rec,burstSize=0){
  const hasRaw=!!(rec.nef||rec.cr3||rec.raw);
  const rawBtn=hasRaw
    ? `<button class="dr" onclick="doDeleteOne('${rec.id}','raw',this)">删 RAW</button>`
    : `<button class="dr" disabled>没RAW</button>`;
  const version=rec.jpg?rec.jpgVersion:rec.nef?rec.nefVersion:rec.cr3?rec.cr3Version:rec.rawVersion;
  const img=rec.jpg||hasRaw
    ? `<img data-src="/api/thumb?id=${encodeURIComponent(rec.id)}&amp;v=${encodeURIComponent(version||'')}" decoding="async" onerror="thumbErr(this)" onclick="openLightbox('${rec.id}')" style="cursor:pointer">`
    : `<div class="ph" onclick="openLightbox('${rec.id}')" style="cursor:pointer">暂时看不到预览</div>`;
  const favOn=favs.has(rec.id);
  const st=selState[rec.id]||{};
  const grade=st.grade||'';
  const gradeBadge=grade?`<span class="b g-${grade.toLowerCase()}">${grade}</span>`:'';
  const noteDot=st.note?`<span class="note-dot" title="${esc(st.note)}" onclick="event.stopPropagation();editNote('${rec.id}')">✎</span>`:'';
  const folder=rec.folder?`<div class="photo-folder" title="${esc(rec.folder)}">${esc(rec.folder)}</div>`:'';
  const burstButton=burstSize?`<button class="burst-link" onclick="openCompare('${rec.id}')">比连拍 · ${burstSize} 张</button>`:'';
  const focusCls=focusId===rec.id?' focus':'';
  return `<div class="card${focusCls}${favOn?' fav-on':''}" data-id="${rec.id}" onmouseenter="focusCard('${rec.id}')">
  <label class="pick"><input type="checkbox" class="pick-box" onchange="togglePick('${rec.id}',this)"></label>
  <button class="fav${favOn?' on':''}" onclick="event.stopPropagation();toggleFav('${rec.id}')" title="点星标保留这张">★</button>
  ${img}
  <div class="fn">${esc(rec.stem)}${noteDot}</div>
  ${folder}
  <div class="badges">${fmtBadges(rec)}${gradeBadge}${burstButton}</div>
  <div class="acts">
  <button class="dj" onclick="doDeleteOne('${rec.id}','jpg',this)">删 JPG</button>
  ${rawBtn}
  <button class="db" onclick="doDeleteOne('${rec.id}','both',this)">删两种</button>
  </div></div>`;
}
const FILTER_VER=3;
let savedFilter=store.get('jr_filter',{});
if(savedFilter.ver!==FILTER_VER) savedFilter={};
let query=savedFilter.query||'', filter=savedFilter.filter||'all', sFilter=savedFilter.sFilter||'all';
let sortKey=savedFilter.sortKey||'shoot', sortDir=savedFilter.sortDir||'desc';
let groupMode=savedFilter.groupMode||'date';
if(groupMode==='group') groupMode='burst';
let selState={};   // 照片 ID -> 收藏、分级、备注
let pendingSave=Promise.resolve();
function hasRaw(rec){return !!(rec.nef||rec.cr3||rec.raw);}
function rawPath(rec){return rec.nef||rec.cr3||rec.raw||'';}
function matchFilter(rec){
  if(filter==='dual' && !(rec.jpg && hasRaw(rec))) return false;
  if(filter==='jpg' && !rec.jpg) return false;
  if(filter==='raw' && !hasRaw(rec)) return false;
  if(sFilter==='fav' && !favs.has(rec.id)) return false;
  if(sFilter==='todo' && (favs.has(rec.id)||sessionDeleted.some(d=>d.id===rec.id))) return false;
  if(sFilter==='rawonly' && !hasRaw(rec)) return false;
  if(sFilter==='broken' && !rec.broken) return false;
  if(query && !(rec.stem.toLowerCase().includes(query) || rec.folder.toLowerCase().includes(query))) return false;
  return true;
}
function kindRank(k){ return k==='dual'?0:k==='jpg'?1:2; }
function recVal(a){
  switch(sortKey){
    case 'size': return a.size||0;
    case 'shoot': return a.shootTs||0;
    case 'ctime': return a.ctime||0;
    case 'iso': return a.iso||0;
    case 'fnum': return a.fnum||0;
    case 'focal': return a.focal||0;
    case 'shutter': return a.shutter||0;
    default: return a.mtime||0;
  }
}
const photoNameOrder=new Intl.Collator(undefined,{numeric:true});
function compareShootTime(a,b){
  return (a.shootTs||0)-(b.shootTs||0)
    ||photoNameOrder.compare(a.folder,b.folder)||photoNameOrder.compare(a.stem,b.stem);
}
function compareRec(a,b){
  const fa=favs.has(a.id)?1:0, fb=favs.has(b.id)?1:0;
  if(fa!==fb) return fb-fa;  // 收藏片始终置顶，不随排序方向翻转
  const byName=a.stem.localeCompare(b.stem)||a.folder.localeCompare(b.folder);
  let c;
  if(sortKey==='name'){
    const pa=a.prefix||'', pb=b.prefix||'';
    if(pa!==pb){ c=pa<pb?-1:1; }
    else{ const na=a.num==null?-1:a.num, nb=b.num==null?-1:b.num; c=na-nb||byName; }
  }else if(sortKey==='type'){
    c=kindRank(a.kind)-kindRank(b.kind)||byName;
  }else{
    const va=recVal(a), vb=recVal(b);
    c=va-vb||byName;
  }
  return c;
}
function sortRecs(arr){
  const compare=sortKey==='shoot'?compareShootTime:compareRec;
  return arr.slice().sort((a,b)=>sortDir==='asc'?compare(a,b):-compare(a,b));
}
function onFilterChange(){
  query=document.getElementById('q').value.trim().toLowerCase();
  filter=document.getElementById('fFilter').value;
  sFilter=document.getElementById('sFilter').value;
  sortKey=document.getElementById('sortKey').value;
  sortDir=document.getElementById('sortDir').value;
  groupMode=document.getElementById('groupMode').value;
  store.set('jr_filter',{ver:FILTER_VER,query,filter,sFilter,sortKey,sortDir,groupMode});
  render();
}
function render(){
  const body=document.getElementById('body');
  const jpg=pairs.filter(x=>x.jpg).length, raw=pairs.filter(hasRaw).length;
  let statTxt=`铺子里共 ${pairs.length} 张 · JPG ${jpg} · RAW ${raw} · 连拍 ${bursts.length} 组`;
  if(exifPending) statTxt+=' · 正在读取拍摄时间…';
  document.getElementById('statsTxt').textContent=statTxt;
  visibleOrder=[];
  let html='';
  const all=pairs.filter(matchFilter);
  const visible=new Map(all.map(rec=>[rec.id,rec]));
  const groups=bursts.map(ids=>ids.map(id=>visible.get(id)).filter(Boolean))
    .filter(group=>group.length>1).map(sortRecs);
  if(groupMode==='flat'){
    const list=sortRecs(all);
    visibleOrder=list.map(r=>r.id);
    const leaders=new Map(groups.map(group=>[group[0].id,group.length]));
    if(list.length){
      html+=`<div class="group"><div class="gh">全部铺开 <span>${list.length} 张</span></div><div class="grid">`;
      list.forEach(r=>html+=photoSlot(r,leaders.get(r.id)));
      html+='</div></div>';
    }
  }else if(groupMode==='date'){
    const leaders=new Map(groups.map(group=>[group[0].id,group.length]));
    const byDate={};
    all.forEach(r=>{ const k=r.shootDate||'未知日期'; (byDate[k]=byDate[k]||[]).push(r); });
    let dgroups=Object.keys(byDate).map(k=>({date:k,arr:sortRecs(byDate[k])}));
    const dRank=d=>d.date==='未知日期'?1:0;
    dgroups.sort((a,b)=>{
      const ra=dRank(a), rb=dRank(b);
      if(ra!==rb) return ra-rb;
      const c=a.date<b.date?-1:1;
      return sortDir==='asc'?c:-c;
    });
    dgroups.forEach(g=>{
      const gs=g.arr;
      visibleOrder.push(...gs.map(r=>r.id));
      const stems=gs.map(r=>r.id).join(',');
      html+=`<div class="group"><div class="gh"><label class="group-pick"><input type="checkbox" onchange="toggleGroup('${stems}',this.checked)"></label>${g.date} <span>${gs.length} 张</span></div><div class="grid">`;
      gs.forEach(r=>html+=photoSlot(r,leaders.get(r.id)));
      html+='</div></div>';
    });
  }else{
    const inBursts=new Set(groups.flatMap(group=>group.map(rec=>rec.id)));
    groups.sort((a,b)=>sortDir==='asc'?compareShootTime(a[0],b[0]):-compareShootTime(a[0],b[0]));
    groups.forEach((gs,i)=>{
      visibleOrder.push(...gs.map(r=>r.id));
      const stems=gs.map(r=>r.id).join(',');
      html+=`<div class="group"><div class="gh"><label class="group-pick"><input type="checkbox" onchange="toggleGroup('${stems}',this.checked)"></label>连拍 ${i+1} <span>${gs.length} 张</span><button class="btn-view" style="margin-left:10px" onclick="openCompare('${gs[0].id}')">并排比较</button></div><div class="grid">`;
      gs.forEach(r=>html+=photoSlot(r));
      html+='</div></div>';
    });
    const alone=sortRecs(all.filter(x=>!inBursts.has(x.id)));
    visibleOrder=visibleOrder.concat(alone.map(r=>r.id));
    if(alone.length){
      const stems=alone.map(r=>r.id).join(',');
      html+=`<div class="group"><div class="gh"><label class="group-pick"><input type="checkbox" onchange="toggleGroup('${stems}',this.checked)"></label>单独出镜 <span>${alone.length} 张</span></div><div class="grid">`;
      alone.forEach(r=>html+=photoSlot(r));
      html+='</div></div>';
    }
  }
  if(!html) html='<div class="empty">请打开照片文件夹，或调整筛选条件</div>';
  body.innerHTML=html;
  setupLazy();
  syncPickBoxes();
}
// Keep one stable grid position per photo so grouping, keyboard navigation and
// range selection use the full list even when most photo controls are unmounted.
function photoSlot(rec, burstSize = 0) {
  return `<div class="card" data-slot="${burstSize}" data-id="${rec.id}"></div>`;
}

const pendingImages = new Set();
const loadingImages = new WeakSet();
let frame = 0;
let loadingCount = 0;

function fillSlot(slot) {
  if (!slot.hasAttribute('data-slot') || slot.firstElementChild) return;
  const id = slot.dataset.id;
  if (!byId[id]) return;
  const template = document.createElement('template');
  template.innerHTML = card(byId[id], Number(slot.dataset.slot));
  const content = template.content.firstElementChild;
  slot.className = content.className;
  slot.onmouseenter = () => focusCard(id);
  slot.replaceChildren(...content.childNodes);
  slot.classList.toggle('picked', selected.has(id));
  slot.querySelector('.pick-box').checked = selected.has(id);
}

function queueImages() {
  if (!frame) frame = requestAnimationFrame(loadNearby);
}

function loadNearby() {
  frame = 0;
  if (loadingCount >= 4) return;
  const candidates = [];
  for (const image of pendingImages) {
    if (!image.isConnected || image.hasAttribute('src') || loadingImages.has(image)) {
      pendingImages.delete(image);
      continue;
    }
    const rect = image.getBoundingClientRect();
    const distance = Math.max(0, rect.top-innerHeight, -rect.bottom, rect.left-innerWidth, -rect.right);
    candidates.push({image,distance});
  }
  candidates.sort((a,b) => a.distance-b.distance);
  for (const {image} of candidates) {
    if (loadingCount >= 4) break;
    pendingImages.delete(image);
    loadingImages.add(image);
    loadingCount++;
    const done = () => {
      image.removeEventListener('load',done);
      image.removeEventListener('error',done);
      image.removeEventListener('jr-released',done);
      loadingImages.delete(image);
      loadingCount--;
      if (!frame && pendingImages.size) queueMicrotask(loadNearby);
    };
    image.addEventListener('load',done);
    image.addEventListener('error',done);
    image.addEventListener('jr-released',done);
    jrWeb.image(image,image.dataset.src);
  }
}

let gridObserver;
function setupLazy() {
  gridObserver?.disconnect();
  pendingImages.clear();
  const scope = photoScope();
  const slots = scope.querySelectorAll('.card');
  gridObserver = new IntersectionObserver((entries, observer) => {
    if (observer !== gridObserver) return;
    for (const {target,isIntersecting} of entries) {
      if (!target.isConnected) continue;
      if (isIntersecting) {
        fillSlot(target);
        const image = target.querySelector('img[data-src]:not([src])');
        if (image && !loadingImages.has(image)) pendingImages.add(image);
      } else if (target.firstElementChild) {
        const image = target.querySelector('img');
        if (image) pendingImages.delete(image);
        if (target.hasAttribute('data-slot') && !target.contains(document.activeElement)) {
          target.replaceChildren();
          target.className = 'card';
          target.onmouseenter = null;
        }
      }
    }
    queueImages();
  },{rootMargin:'380px'});
  for (const slot of slots) gridObserver.observe(slot);
}

function renderSessionStats(){
  const totals={jpg:0,raw:0,bytes:0};
  for(const item of sessionDeleted){
    for(const file of item.files){
      totals.bytes+=file.size||0;
      if(file.format==='jpg'||file.format==='raw')totals[file.format]++;
    }
  }
  document.getElementById('sessionStat').textContent=
    `本次送走 JPG ${totals.jpg} · RAW ${totals.raw} · 腾出 ${fmtSize(totals.bytes)||'0 B'}`;
}
function recordRestored(ids){
  if(!ids.size)return;
  for(const item of sessionDeleted){
    item.files=item.files.filter(file=>!ids.has(file.id));
  }
  sessionDeleted=sessionDeleted.filter(item=>item.files.length);
  renderSessionStats();
}
function forgetUndoFiles(ids){
  for(const op of undoStack)op.ids=op.ids.filter(id=>!ids.has(id));
  undoStack=undoStack.filter(op=>op.ids.length);
  setUndo(!undoStack.length);
}
function recordDeletion(entries){
  undoStack.push({ids:entries.map(e=>e.id),photos:[...new Set(entries.map(e=>e.photoId))]});
  setUndo(false);
  applyLocalDelete(entries);
  renderSessionStats();
  refreshTrashCount().catch(()=>{});
}
function applyLocalDelete(entries){
  const filesByPhoto=new Map();
  entries.forEach(entry=>{
    if(!filesByPhoto.has(entry.photoId))filesByPhoto.set(entry.photoId,[]);
    filesByPhoto.get(entry.photoId).push(entry);
  });
  for(const [id,files] of filesByPhoto){
    const rec=byId[id];
    sessionDeleted.push({id,stem:rec?.stem||files[0].rel,fav:favs.has(id),
      shootTs:rec?.shootTs||0,shootDate:rec?.shootDate,files});
    if(!rec)continue;
    const paths=new Set(files.map(e=>e.orig));
    for(const field of ['jpg','nef','cr3','raw']){
      if(paths.has(rec[field]))rec[field]=null;
    }
    const raw=hasRaw(rec);
    if(!rec.jpg)rec.jpgSize=0;
    if(!raw)rec.rawSize=0;
    rec.size=rec.jpgSize+rec.rawSize;
    rec.kind=raw?(rec.jpg?'dual':'raw'):'jpg';
    if(!rec.jpg&&!raw){
      delete byId[id]; selected.delete(id);
      if(focusId===id)focusId=null;
    }
  }
  pairs=pairs.filter(r=>byId[r.id]);
  bursts=bursts.map(ids=>ids.filter(id=>byId[id])).filter(ids=>ids.length>=2);
  render(); refreshBatch();
  if(document.getElementById('compareView').classList.contains('show')){
    renderCompare();
  }
}
let singleRemoving=false;
async function doDeleteOne(stem,target,btn){
  if(singleRemoving||batchRemoving||undoing||!eligibleDeleteItems([stem],target).length)return;
  singleRemoving=true;
  if(btn)btn.disabled=true;
  try{
    const r=await jrWeb.request('/api/delete',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({root:document.getElementById('dir').value.trim(),items:[{id:stem,target}]})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const d=await r.json();
    if(d.failed&&d.failed.length){
      alert('部分文件未能移入回收站：'+d.failed.map(x=>x.error).join('；'));
    }
    if(d.entries&&d.entries.length){
      recordDeletion(d.entries);
    }
  }catch(e){
    alert('哎呀，这张没送走：'+e.message+'（确认本地铺子还在运行哦）');
  }finally{
    singleRemoving=false;
    if(btn)btn.disabled=false;
  }
}
function fmtFmt(rec){return [rec.jpg?'JPG':'',(rec.nef||rec.cr3||rec.raw)?'RAW':''].filter(Boolean).join('+');}
function focusCard(stem){
  if(focusId===stem)return;
  focusId=stem;
  document.querySelectorAll('.card.focus').forEach(c=>c.classList.remove('focus'));
  document.querySelectorAll(`.card[data-id="${CSS.escape(stem)}"]`).forEach(el=>el.classList.add('focus'));
}
function photoScope(){
  return document.getElementById(document.getElementById('compareView').classList.contains('show')?'cmpGrid':'body');
}
function moveFocus(key,extend){
  const scope=photoScope();
  const cards=[...scope.querySelectorAll('.card')];
  if(!cards.length)return;
  const current=cards.findIndex(card=>card.dataset.id===focusId);
  let next=Math.max(0,current);
  if(key==='Home')next=0;
  else if(key==='End')next=cards.length-1;
  else if(current>=0){
    const dir=key==='ArrowLeft'||key==='ArrowUp'?-1:1;
    if(key==='ArrowLeft'||key==='ArrowRight')next=Math.max(0,Math.min(current+dir,cards.length-1));
    else{
      const origin=cards[current].getBoundingClientRect();
      let rowTop=null, best=Infinity;
      for(let i=current+dir;i>=0&&i<cards.length;i+=dir){
        const rect=cards[i].getBoundingClientRect();
        if(Math.abs(rect.top-origin.top)<1)continue;
        if(rowTop!==null&&Math.abs(rect.top-rowTop)>=1)break;
        rowTop=rect.top;
        const distance=Math.abs(rect.left-origin.left);
        if(distance<best){best=distance;next=i;}
      }
    }
  }
  const id=cards[next].dataset.id;
  if(extend){
    let anchor=cards.findIndex(card=>card.dataset.id===pickAnchor);
    if(!rangeBase||anchor<0){
      anchor=Math.max(0,current);
      pickAnchor=cards[anchor].dataset.id;
      rangeBase=new Set(selected);
    }
    selected=new Set(rangeBase);
    for(const card of cards.slice(Math.min(anchor,next),Math.max(anchor,next)+1))selected.add(card.dataset.id);
    syncPickBoxes(); refreshBatch();
  }else{
    pickAnchor=id; rangeBase=null;
  }
  focusCard(id);
  scope.focus({preventScroll:true});
  fillSlot(cards[next]);
  cards[next].scrollIntoView({block:'nearest',inline:'nearest'});
}
function toggleFav(stem){
  if(favs.has(stem))favs.delete(stem); else favs.add(stem);
  const cur=selState[stem]||{};
  selState[stem]={...cur,fav:favs.has(stem)};
  saveState();
  const el=document.querySelector(`.card[data-id="${CSS.escape(stem)}"]`);
  if(el){
    el.classList.toggle('fav-on',favs.has(stem));
    const b=el.querySelector('.fav'); if(b)b.classList.toggle('on',favs.has(stem));
  }
}
function editNote(stem){
  const cur=(selState[stem]&&selState[stem].note)||'';
  const v=prompt('给这张写备注（留空清除）：',cur);
  if(v===null)return;
  const st=selState[stem]||{};
  selState[stem]={...st,note:v.trim()};
  saveState();render();
}
function setGrade(stem,g){
  const cur=selState[stem]||{};
  selState[stem]={...cur,grade:(cur.grade===g?'':g)};
  saveState();render();
}
function batchGrade(g){
  if(!selected.size){alert('先勾选要分级的片');return;}
  selected.forEach(st=>{
    const cur=selState[st]||{};
    selState[st]={...cur,grade:g};
  });
  saveState();render();
}
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.isComposing||e.keyCode===229||document.querySelector('dialog[open]'))return;
  const key=e.key.toLowerCase();
  const preview=document.getElementById('lightbox').classList.contains('show');
  const inTrash=document.getElementById('trashView').classList.contains('show');
  const inCompare=document.getElementById('compareView').classList.contains('show');
  const target=e.target instanceof Element?e.target:null;
  if(toolMore.open){
    if(e.key==='Escape'){ e.preventDefault(); closeMore(true); }
    return;
  }
  const editing=target?.isContentEditable||target?.closest('input:not([type=checkbox]):not([type=radio]),textarea,select');
  if(e.altKey)return;
  if(e.key==='Escape'&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
    if(preview)closeLightbox();
    else if(inTrash)closeTrash();
    else if(inCompare)closeCompare();
    else if(!editing)clearPick();
    else return;
    e.preventDefault();
    return;
  }
  if(editing&&!(key==='f'&&!e.shiftKey&&(e.ctrlKey||e.metaKey)&&!preview&&!inTrash&&!inCompare))return;
  if(e.ctrlKey||e.metaKey){
    if(e.shiftKey)return;
    if(key==='z'){
      e.preventDefault();
      if(!e.repeat){
        if(preview&&lbTrash&&undoStack.length)closeLightbox();
        undoLast(preview&&!lbTrash);
      }
    }else if(key==='a'&&!preview){
      e.preventDefault();
      if(inTrash)toggleAll(true);
      else{
        previewIds().forEach(id=>selected.add(id));
        pickAnchor=null; rangeBase=null;
        syncPickBoxes(); refreshBatch();
      }
    }else if(key==='f'&&!preview&&!inTrash&&!inCompare){
      e.preventDefault();
      const search=document.getElementById('q');
      search.focus(); search.select();
    }
    if(!(e.metaKey&&!e.ctrlKey&&e.key==='Backspace'))return;
  }
  if(inTrash&&!preview)return;
  if(e.key.startsWith('Arrow')||e.key==='Home'||e.key==='End'){
    if(target?.closest('summary'))return;
    if(preview){
      if(e.shiftKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
      stepLb(e.key==='ArrowLeft'?-1:1);
    }else moveFocus(e.key,e.shiftKey);
    e.preventDefault();
    return;
  }
  if(e.shiftKey||e.repeat)return;
  if(preview&&lbTrash)return;
  const id=preview?lbList[lbIdx]:focusId;
  const ids=previewIds();
  const current=preview?id:ids.includes(id)?id:ids[0];
  if(!current)return;
  if(e.key==='Delete'||(e.metaKey&&e.key==='Backspace')){
    e.preventDefault();
    if(preview||id===current||ids.some(photoId=>selected.has(photoId)))deleteWithKeyboard(current,preview,ids);
  }else if(['j','k','l'].includes(key)&&!target?.closest('summary')){
    const format={j:'jpg',k:'raw',l:'both'}[key];
    e.preventDefault();
    if(preview)lbDelete(format); else if(id===current)doDeleteOne(id,format,null);
  }else if(!preview&&!target?.closest('button,input,summary,a')&&(e.key==='Enter'||e.key===' ')){
    e.preventDefault();
    focusCard(current);
    if(e.key==='Enter')openLightbox(current);
    else{
      const box=photoScope().querySelector(`.card[data-id="${CSS.escape(current)}"] .pick-box`);
      togglePick(current,{checked:!selected.has(current)});
    }
  }
});
document.addEventListener('keyup',e=>{if(e.key==='Shift')rangeBase=null;});
async function deleteWithKeyboard(current,preview,scopeIds){
  const chosen=preview?[]:scopeIds.filter(id=>selected.has(id));
  const ids=chosen.length?chosen:[current];
  const items=eligibleDeleteItems(ids,'both');
  if(!items.length)return;
  const count=`${ids.length} 张照片`;
  const moved=await postBatch('移入回收站',`将移动${count}的 JPG 和 RAW。`,[{label:count,items}]);
  if(moved&&preview&&document.getElementById('lightbox').classList.contains('show'))refreshLightbox(current);
}
function togglePick(stem,box){
  if(box.checked)selected.add(stem); else selected.delete(stem);
  focusCard(stem);
  pickAnchor=stem; rangeBase=null;
  syncPickBoxes(); refreshBatch();
}
function toggleGroup(stems,checked){
  for(const id of stems.split(','))if(id)checked?selected.add(id):selected.delete(id);
  syncPickBoxes();refreshBatch();
}
function toggleAllPick(checked){
  for(const id of visibleOrder)checked?selected.add(id):selected.delete(id);
  syncPickBoxes();refreshBatch();
}
function syncPickBoxes(){
  document.querySelectorAll('.card:not(:empty)').forEach(el=>{
    const s=el.dataset.id, on=selected.has(s);
    el.classList.toggle('picked',on);
    const box=el.querySelector('.pick-box'); if(box)box.checked=on;
  });
  syncGroupChecks();
}
function syncGroupChecks(){
  document.querySelectorAll('.group').forEach(g=>{
    const boxes=g.querySelectorAll('.card');
    if(!boxes.length)return;
    const all=[...boxes].every(b=>selected.has(b.dataset.id));
    const gp=g.querySelector('.group-pick input');
    if(gp)gp.checked=all;
  });
  const pa=document.getElementById('pickAll');
  if(pa){ pa.checked=visibleOrder.length>0&&visibleOrder.every(id=>selected.has(id)); }
}
function clearPick(){
  selected.clear();
  document.querySelectorAll('.card.picked').forEach(el=>el.classList.remove('picked'));
  pickAnchor=null; rangeBase=null;
  document.querySelectorAll('.pick-box').forEach(b=>{b.checked=false;b.closest('.card').classList.remove('picked');});
  refreshBatch(); syncGroupChecks();
}
function refreshBatch(){
  const n=selected.size;
  document.getElementById('batchBar').classList.toggle('show',n>0);
  document.getElementById('batchInfo').textContent=`已挑 ${n} 张`;
}
function eligibleDeleteItems(ids,target){
  return ids.filter(id=>{
    const photo=byId[id];
    if(!photo)return false;
    return target==='jpg'?photo.jpg:target==='raw'?hasRaw(photo):photo.jpg||hasRaw(photo);
  }).map(id=>({id,target}));
}
function confirmBatchRemoval({title,summary,options,root}){
  const dialog=document.getElementById('batchDialog');
  const choices=document.getElementById('batchChoices');
  const estimateText=document.getElementById('batchEstimate');
  const confirmButton=document.getElementById('batchConfirm');
  let chosen=0, revision=0;
  dialog.returnValue='';
  document.getElementById('batchDialogTitle').textContent=title;
  document.getElementById('batchDialogRoot').textContent='目录：'+root;
  document.getElementById('batchDialogSummary').textContent=summary;
  document.getElementById('batchScope').hidden=options.length<2;
  choices.replaceChildren();
  options.forEach((option,index)=>{
    const label=document.createElement('label');
    const radio=document.createElement('input');
    radio.type='radio'; radio.name='batchScope'; radio.checked=index===0;
    radio.addEventListener('change',()=>{chosen=index; updateEstimate();});
    label.append(radio,option.label);
    choices.append(label);
  });

  async function updateEstimate(){
    const current=++revision;
    const items=options[chosen].items;
    confirmButton.disabled=true;
    estimateText.textContent=items.length?'正在计算文件数量和空间…':'这个范围内没有可移入回收站的文件。';
    if(!items.length)return;
    try{
      const response=await jrWeb.request('/api/estimate',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({root,items})});
      if(!response.ok)throw new Error('HTTP '+response.status);
      const estimate=await response.json();
      if(current!==revision||!dialog.open)return;
      if(!estimate.count){
        estimateText.textContent='这个范围内没有可移入回收站的文件。';
        return;
      }
      estimateText.textContent=`将移动 ${estimate.count} 个文件，预计腾出 ${fmtSize(estimate.bytes)||'0 B'}。文件可在回收站保留 14 天。`;
      confirmButton.disabled=false;
    }catch(error){
      if(current===revision&&dialog.open)estimateText.textContent='无法计算待删除文件，请关闭后重试。';
    }
  }

  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      revision++;
      resolve(dialog.returnValue==='confirm'&&!confirmButton.disabled?options[chosen].items:[]);
    },{once:true});
    dialog.showModal();
    updateEstimate();
  });
}

let batchRemoving=false;
async function postBatch(title,summary,options){
  if(batchRemoving||singleRemoving||undoing)return;
  const root=scannedDir;
  const currentScan=scanId;
  const sameScan=()=>root&&scanId===currentScan&&document.getElementById('dir').value.trim()===root;
  if(!sameScan())return;
  batchRemoving=true;
  try{
    const items=await confirmBatchRemoval({title,summary,options,root});
    if(!items.length)return;
    if(!sameScan()){alert('目录已切换，请重新确认删除范围。');return;}
    document.getElementById('batchInfo').textContent='正在移入回收站…';
    const r=await jrWeb.request('/api/delete',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({root,items})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const d=await r.json();
    if(d.entries.length&&sameScan())recordDeletion(d.entries);
    if(d.failed.length){
      const reasons=[...new Set(d.failed.map(item=>item.error))];
      alert(`${d.failed.length} 个文件未能移入回收站：`+reasons.slice(0,3).join('；'));
    }
    return d.entries.length>0&&sameScan();
  }catch(e){alert('移入回收站失败：'+e.message);}
  finally{batchRemoving=false;refreshBatch();}
}
async function batchDelete(target){
  const ids=[...selected];
  const visible=new Set(visibleIds());
  const shown=ids.filter(id=>visible.has(id));
  const hidden=ids.length-shown.length;
  const format=target==='jpg'?'JPG':target==='raw'?'RAW':'JPG 和 RAW';
  const options=[{label:`只处理可见的 ${shown.length} 张`,items:eligibleDeleteItems(shown,target)}];
  if(hidden)options.push({label:`处理全部已选 ${ids.length} 张（包括隐藏照片）`,items:eligibleDeleteItems(ids,target)});
  await postBatch('移入回收站 · '+format,
    `已选 ${ids.length} 张，当前可见 ${shown.length} 张，筛选隐藏 ${hidden} 张。`,options);
}
async function deleteUnfav(entireDirectory){
  const candidates=entireDirectory?Object.keys(byId):visibleIds();
  const ids=candidates.filter(id=>!favs.has(id));
  if(!ids.length){alert('这个范围内没有未收藏的照片。');return;}
  const scope=entireDirectory?'整个目录（包括当前筛选未显示的照片）':'当前筛选结果';
  await postBatch('清理未收藏',`${scope}中有 ${ids.length} 张未收藏照片，将移动其 JPG 和 RAW。`,
    [{label:scope,items:eligibleDeleteItems(ids,'both')}]);
}
function fmtTime(ts){ if(!ts)return''; const d=new Date(ts*1000); const p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; }
function dayKey(ts,dateStr){
  if(dateStr) return dateStr;
  if(ts){ const d=new Date(ts*1000); const p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; }
  return '未知场次';
}
function csvCell(c){ return `"${String(c==null?'':c).replace(/"/g,'""')}"`; }
function exportCSV(){
  const header=['文件名','格式','收藏','去向','拍摄时间','含RAW','光圈','快门','ISO','焦距(mm)','分级','备注','大小(字节)','JPG路径','RAW路径'];
  const buckets={};
  const pushRow=(day,row)=>{ (buckets[day]=buckets[day]||[]).push(row); };
  Object.values(byId).forEach(r=>{
    const st=selState[r.id]||{};
    pushRow(dayKey(r.shootTs,r.shootDate), [r.stem, fmtFmt(r), favs.has(r.id)?'是':'否', '保留', fmtTime(r.shootTs),
      hasRaw(r)?'是':'否', r.fnum||'', fmtShutter(r.shutter), r.iso||'', r.focal||'',
      st.grade||'', st.note||'', (r.jpgSize||0)+(r.rawSize||0), r.jpg||'', rawPath(r)]);
  });
  sessionDeleted.forEach(d=>{
    const jpg=d.files.find(file=>file.format==='jpg');
    const raw=d.files.find(file=>file.format==='raw');
    const formats=[jpg?'JPG':'',raw?'RAW':''].filter(Boolean).join('+');
    const size=d.files.reduce((total,file)=>total+(file.size||0),0);
    pushRow(dayKey(d.shootTs,d.shootDate), [d.stem, formats, d.fav?'是':'否', '已删', fmtTime(d.shootTs), raw?'是':'否',
      '', '', '', '', '', '', size, jpg?.orig||'', raw?.orig||'']);
  });
  const days=Object.keys(buckets).sort();
  const stamp=new Date().toISOString().slice(0,10);
  days.forEach(day=>{
    const rows=[header,...buckets[day]];
    const csv='﻿'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    const suffix=days.length>1?('_'+day):'';
    a.download=`挑片清单_${stamp}${suffix}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),500);
  });
}
async function exportFavs(){
  const stems=Object.keys(byId).filter(s=>favs.has(s));
  if(!stems.length){ alert('还没有标星收藏的照片哦'); return; }
  if(!confirm(`要把这 ${stems.length} 张收藏片的 JPG+RAW 复制到导出目录吗？原片不会移动。`))return;
  try{
    const r=await jrWeb.request('/api/export_favs',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({root:document.getElementById('dir').value.trim(),ids:stems})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const d=await r.json();
    const n=(d.copied||[]).length, f=(d.failed||[]).length;
    alert(`已导出 ${n} 组收藏片到：\n${d.dest}${f?`\n${f} 组失败：`+d.failed.map(x=>x.stem).join('、'):''}`);
  }catch(e){ alert('导出失败：'+e.message); }
}
let undoing=false;
async function undoLast(inPreview=false){
  if(undoing||singleRemoving||batchRemoving)return;
  const last=undoStack.pop();
  if(!last)return;
  undoing=true;
  const previous=lbList[lbIdx];
  setUndo(true);
  try{
    const r=await jrWeb.request('/api/restore',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({root:scannedDir,ids:last.ids})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const d=await r.json();
    const restored=new Set(d.ok);
    const remaining=last.ids.filter(id=>!restored.has(id));
    if(remaining.length)undoStack.push({...last,ids:remaining});
    if(d.fail?.length)alert('有几个没能放回去：'+d.fail.map(x=>x.error).join('；'));
    recordRestored(restored);
    if(restored.size){
      await doScan();
      if(inPreview){
        const id=last.photos.find(id=>byId[id])||(byId[previous]?previous:visibleOrder[0]);
        if(id)openLightbox(id);
      }else if(document.getElementById('trashView').classList.contains('show')){
        await openTrash();
      }
    }
  }catch(e){
    alert('哎呀，撤回失败：'+e.message);
    undoStack.push(last);
  }finally{
    undoing=false;
    setUndo(!undoStack.length);
  }
}
/* ===== 回收站 ===== */
async function refreshTrashCount(){
  const r=await jrWeb.request('/api/trash');
  if(!r.ok)throw new Error('HTTP '+r.status);
  const d=await r.json();
  trash=d.photos||[];
  document.getElementById('tcount').textContent=trash.length;
}
async function openTrash(){
  await refreshTrashCount(); renderTrash(); jrWeb.observeTrash(); syncSelInfo();
  document.getElementById('trashView').classList.add('show');
}
function closeTrash(){document.getElementById('trashView').classList.remove('show');}
function trashPreviewUrls(photo,size){
  const ids=[photo.jpgId||photo.rawId||photo.ids[0]];
  if(photo.jpgId&&photo.rawId)ids.push(photo.rawId);
  return ids.map(id=>'/api/'+size+'?trashId='+encodeURIComponent(id));
}
function tryNextPreview(img){
  const next=img.dataset.nextPreview;
  if(!next)return false;
  delete img.dataset.nextPreview;
  jrWeb.image(img,next);
  return true;
}
function renderTrash(){
  const body=document.getElementById('trashBody');
  if(!trash.length){
    body.innerHTML='<div class="empty">回收站为空</div>';
    return;
  }
  body.innerHTML=trash.map(photo=>{
    const [preview,fallback]=trashPreviewUrls(photo,'thumb');
    const actions=[['JPG',photo.jpgId],['RAW',photo.rawId]].filter(([,id])=>id).map(([format,id])=>
      `<button data-restore-id="${esc(id)}" onclick="restoreTrash([this.dataset.restoreId])">恢复 ${format}</button>`
    ).join('');
    return `
    <div class="trow">
      <input type="checkbox" data-id="${esc(photo.id)}" aria-label="选择 ${esc(photo.rel)}" onchange="syncSelInfo()">
      <button class="trash-preview-btn" data-preview="${esc(photo.id)}" aria-label="预览 ${esc(photo.rel)}" onclick="openLightbox(this.dataset.preview,true)">
        <span>预览</span><img data-web-preview="${esc(preview)}" data-next-preview="${esc(fallback)}" loading="lazy" alt="" onerror="if(!tryNextPreview(this))this.remove()">
      </button>
      <div class="meta">
        <div>${esc(photo.rel)}</div>
        <div class="orig">${esc(photo.orig)}</div>
        <div class="note">${esc(photo.time)}${photo.days!=null?` · 已保留 ${photo.days} 天`:''}</div>
      </div>
      <div class="size">${fmtSize(photo.size)}</div>
      <div class="trash-restore-actions">${actions}</div>
    </div>`;
  }).join('');
}
function selIds(){
  const selectedPhotos=new Set([...document.querySelectorAll('#trashBody input:checked')].map(box=>box.dataset.id));
  return trash.filter(photo=>selectedPhotos.has(photo.id)).flatMap(photo=>photo.ids);
}
function toggleAll(checked){document.querySelectorAll('#trashBody input[type=checkbox]').forEach(c=>c.checked=checked);syncSelInfo();}
function syncSelInfo(){
  const all=[...document.querySelectorAll('#trashBody input[type=checkbox]')];
  const n=all.filter(c=>c.checked).length;
  const info=document.getElementById('selInfo');
  if(info)info.textContent=all.length?`已选 ${n}/${all.length}`:'';
  const ca=document.getElementById('checkAll');
  if(ca)ca.checked=all.length>0&&all.every(c=>c.checked);
}
async function restoreSel(){
  const ids=selIds();
  if(!ids.length){alert('先勾选要恢复的照片');return;}
  await restoreTrash(ids);
}
let restoringTrash=false;
async function restoreTrash(ids){
  if(restoringTrash)return;
  restoringTrash=true;
  const buttons=document.querySelectorAll('.trash-restore-actions button,.tv-restore');
  buttons.forEach(button=>button.disabled=true);
  try{
    const r=await jrWeb.request('/api/restore',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({root:scannedDir,ids})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const result=await r.json();
    const restored=new Set(result.ok);
    forgetUndoFiles(restored);
    recordRestored(restored);
    await doScan();
    await openTrash();
    if(result.fail.length)alert('有文件未能恢复：'+result.fail.map(item=>item.error).join('；'));
  }catch(e){alert('恢复失败：'+e.message);}
  finally{
    buttons.forEach(button=>button.disabled=false);
    restoringTrash=false;
  }
}
async function purgeSel(){
  const ids=selIds(); if(!ids.length){alert('先勾选要永久删掉的照片哦');return;}
  if(!confirm('永久删掉选中的照片，找不回啦，确定？'))return;
  await purgeTrash({ids});
}
async function purgeAll(){
  if(!trash.length)return;
  if(!confirm('把小屋里的照片全部永久删掉，找不回啦，确定？'))return;
  await purgeTrash({all:true});
}
let purgingTrash=false;
async function purgeTrash(selection){
  if(purgingTrash)return;
  purgingTrash=true;
  try{
    const r=await jrWeb.request('/api/purge',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(selection)});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const result=await r.json();
    forgetUndoFiles(new Set(result.ok));
    await openTrash();
    const failures=result.fail.length?'，未删除 '+result.fail.length+' 个文件：'+result.fail.map(item=>item.error).join('；'):'';
    alert(`已永久删除 ${result.ok.length} 个文件${failures}`);
  }catch(e){alert('永久删除未完成：'+e.message);}
  finally{purgingTrash=false;}
}
async function init(){
  document.getElementById('body').innerHTML='<div class="empty loading">掌柜正在清点相册…</div>';
  document.getElementById('q').value=query;
  document.getElementById('fFilter').value=filter;
  document.getElementById('sFilter').value=sFilter;
  document.getElementById('sortKey').value=sortKey;
  document.getElementById('sortDir').value=sortDir;
  document.getElementById('groupMode').value=groupMode;
  const savedDir=store.get('jr_dir','');
  if(savedDir){ document.getElementById('dir').value=savedDir; }
  else{
    try{
      const r=await jrWeb.request('/api/drives'); const d=await r.json();
      const c=(d.cards||[])[0];
      if(c) document.getElementById('dir').value=c.dcim;
    }catch(e){}
  }
  document.getElementById('dirManual').value=document.getElementById('dir').value;
  await populateDirs();
  await doScan();
}
for(const [id,value] of [['q',query],['fFilter',filter],['sFilter',sFilter],['sortKey',sortKey],['sortDir',sortDir],['groupMode',groupMode]])document.getElementById(id).value=value;
jrWeb.start(doScan);
