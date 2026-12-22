import * as library from './library.js';
import {get,put,trim} from './storage.js';

const byId = id => document.getElementById(id);
const status = message => { byId('webStatus').textContent = message; };
const images = new WeakMap();
const inFlight = new Map();
const recentThumbs = new Map();
let requestId = 0, nextWorker = 0, cached = 0;
let thumbnailWorkers = [];
let fullWorker;
let directoryObserver;
let writesInProgress = 0;

function worker() {
  const instance = new Worker('./preview-worker.js',{type:'module'});
  const tasks = new Map();
  instance.onmessage = ({data}) => {
    const task = tasks.get(data.id);
    tasks.delete(data.id);
    if (data.error) task?.reject(new Error(data.error));
    else task?.resolve(data.blob);
  };
  instance.onerror = () => {
    for (const task of tasks.values()) task.reject(new Error('预览进程不可用'));
    tasks.clear();
  };
  return (file,raw,full) => new Promise((resolve,reject) => {
    const id = requestId++;
    tasks.set(id,{resolve,reject});
    instance.postMessage({id,file,raw,full});
  });
}

async function previewBlob(url) {
  const query = new URL(url,location.href);
  const full = query.pathname.endsWith('/full');
  let item;
  let key;
  if (query.searchParams.has('trashId')) {
    const id = query.searchParams.get('trashId');
    const stored = await library.trashFile(id);
    if (stored) {
      item = {file:stored.file,kind:stored.entry.format};
      key = 'trash:' + id;
    }
  } else {
    const root = library.current();
    const rec = root?.records.get(query.searchParams.get('id'));
    if (rec) item = root.files.get(rec.jpg || rec.nef || rec.cr3 || rec.raw);
    if (item) key = library.keyFor(item,root);
  }
  if (!item) throw new Error('找不到预览文件');
  const raw = item.kind !== 'jpg';
  if (full) {
    if (!raw) return item.file;
    fullWorker ||= worker();
    return fullWorker(item.file,true,true);
  }
  key = '400-v1:' + key;
  if (recentThumbs.has(key)) return recentThumbs.get(key);
  if (!inFlight.has(key)) {
    const job = (async () => {
      const saved = await get('thumbs',key).catch(() => null);
      if (saved) return saved;
      if (!thumbnailWorkers.length) thumbnailWorkers = [worker(),worker()];
      let blob;
      try { blob = await thumbnailWorkers[nextWorker++ % thumbnailWorkers.length](item.file,raw,false); }
      catch (error) { if (raw) throw error; return item.file; }
      put('thumbs',key,blob).then(() => {
        if (++cached % 64 === 0) return trim('thumbs',3800);
      }).catch(() => {});
      return blob;
    })();
    inFlight.set(key,job);
    job.then(blob => {
      if (blob.size < 200000) {
        if (recentThumbs.size >= 120) recentThumbs.delete(recentThumbs.keys().next().value);
        recentThumbs.set(key,blob);
      }
      inFlight.delete(key);
    },() => inFlight.delete(key));
  }
  return inFlight.get(key);
}

function release(element) {
  const previous = images.get(element);
  if (previous?.url) URL.revokeObjectURL(previous.url);
  images.delete(element);
}

function image(element,path) {
  if (element.dataset.src && images.has(element)) return;
  release(element);
  const pending = {};
  images.set(element,pending);
  previewBlob(path).then(blob => {
    if (images.get(element) !== pending || !element.isConnected) {
      element.dispatchEvent(new Event('jr-released'));
      return;
    }
    pending.url = URL.createObjectURL(blob);
    element.src = pending.url;
  }, () => {
    if (images.get(element) === pending) element.dispatchEvent(new Event('error'));
    else element.dispatchEvent(new Event('jr-released'));
  });
}

// Keep detached thumbnails from retaining their local Blob URLs after a filter or directory change.
new MutationObserver(records => {
  for (const record of records) for (const child of record.removedNodes) {
    if (child.nodeType !== Node.ELEMENT_NODE || child.isConnected) continue;
    const removed = child.matches('img') ? [child] : child.querySelectorAll('img');
    for (const element of removed) {
      if (images.has(element)) {
        const decoding = !images.get(element).url;
        release(element);
        if (!decoding) element.dispatchEvent(new Event('jr-released'));
      }
    }
  }
}).observe(document.body,{childList:true,subtree:true});

function observeTrash() {
  directoryObserver?.disconnect();
  directoryObserver = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      directoryObserver.unobserve(entry.target);
      image(entry.target,entry.target.dataset.webPreview);
    }
  },{rootMargin:'160px'});
  document.querySelectorAll('#trashBody img[data-web-preview]').forEach(element => directoryObserver.observe(element));
}

async function request(path,options={}) {
  const url = new URL(path,location.href);
  const route = url.pathname;
  const writes = ['/api/delete','/api/restore','/api/purge','/api/export_favs'].includes(route) ||
    (route === '/api/state' && options.method === 'POST');
  if (writes) writesInProgress++;
  let result;
  try {
    if (route === '/api/export_favs' && !window.showDirectoryPicker) {
      return Response.json({error:'浏览器不支持复制收片，请在「更多」中导出清单'}, {status:400});
    }
    const data = options.body ? JSON.parse(options.body) : {};
    switch (route) {
      case '/api/drives': result = {cards:[]}; break;
      case '/api/scan': {
        const snapshot = library.scan(url.searchParams.has('readyOnly'));
        // The desktop UI edits records locally. Clone only the flat records,
        // avoiding a JSON encode/decode pass for thousands of photos.
        if (snapshot.pairs) snapshot.pairs = snapshot.pairs.map(rec => ({...rec}));
        return {ok:true,json:async () => snapshot};
      }
      case '/api/state':
        if (options.method === 'POST') {
          if (data.root) await put('settings','marks:'+data.root,data.items);
          result = {ok:true};
        } else result = {items:await library.loadMarks()};
        break;
      case '/api/estimate': result = library.estimate(data.items); break;
      case '/api/delete': result = await library.moveToTrash(data.items); break;
      case '/api/restore': result = await library.restore(data.ids); break;
      case '/api/purge': result = await library.purge(data.ids,data.all); break;
      case '/api/trash': result = {photos:await library.trashGroups()}; break;
      case '/api/export_favs': {
        const output = await showDirectoryPicker({mode:'readwrite',id:'jr-export'});
        result = await library.exportPhotos(data.ids,output);
        break;
      }
      default: return Response.json({error:'操作不可用'}, {status:404});
    }
    return Response.json(result);
  } catch (error) {
    if (error.name === 'AbortError') return Response.json({dest:'已取消',copied:[],failed:[]});
    if (route === '/api/restore' || route === '/api/purge') {
      return Response.json({ok:[],fail:[{error:error.message}]});
    }
    if (route === '/api/delete') return Response.json({entries:[],failed:[{error:error.message}]});
    return Response.json({error:error.message}, {status:400});
  } finally {
    if (writes) writesInProgress--;
  }
}

function setupInstallAndUpdates() {
  const button = byId('webInstall');
  const standalone = matchMedia('(display-mode: standalone)');
  let installed = standalone.matches || navigator.standalone === true;
  let prompt;
  button.hidden = installed;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    if (installed) return;
    prompt = event;
  });
  button.addEventListener('click', async () => {
    if (installed || button.disabled) return;
    if (prompt) {
      const request = prompt;
      prompt = null;
      button.disabled = true;
      try {
        await request.prompt();
        const choice = await request.userChoice;
        if (choice.outcome === 'accepted') button.hidden = true;
        return;
      } catch {
        // Some browser profiles only allow installation through the browser menu.
      } finally {
        button.disabled = false;
      }
    }
    const agent = navigator.userAgent;
    let steps = '请用 Chrome 或 Edge 打开此网址，在地址栏或浏览器菜单里选择安装应用。';
    if (/iPhone|iPad|iPod/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      steps = '在 Safari 中点“共享”，选择“添加到主屏幕”。';
    } else if (/Macintosh/.test(agent) && /Safari/.test(agent) && !/Chrome|Chromium/.test(agent)) {
      steps = '在 macOS 14 或更高版本的 Safari 中，打开“文件”菜单，选择“添加到程序坞”，再点“添加”。';
    } else if (/Edg\//.test(agent)) {
      steps = '在 Edge 右上角打开“…”菜单，找到“应用”，选择“将此站点作为应用安装”。已安装时可从“应用”打开。';
    } else if (/Chrome\//.test(agent)) {
      steps = '在 Chrome 的地址栏点安装图标，或在右上角菜单里找到“安装网页应用”。如果已安装，可以从应用列表打开。';
    }
    byId('installSteps').textContent = steps;
    byId('installHelp').showModal();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    prompt = null;
    button.hidden = true;
  });
  if (!('serviceWorker' in navigator)) return;
  const controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(registration => {
    let applying = false;
    const show = () => {
      if (registration.waiting && navigator.serviceWorker.controller) byId('webUpdate').hidden = false;
    };
    registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange',show));
    byId('webApplyUpdate').addEventListener('click', () => {
      if (writesInProgress || document.querySelector('dialog[open]')) {
        status('请完成当前操作后再更新。');
        return;
      }
      if (!registration.waiting) { location.reload(); return; }
      applying = true;
      byId('webApplyUpdate').disabled = true;
      registration.waiting.postMessage('apply-update');
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (applying) location.reload();
      else if (controlled) byId('webUpdate').hidden = false;
    });
    const check = () => { if (navigator.onLine) registration.update().catch(() => {}); };
    window.addEventListener('online',check);
    document.addEventListener('visibilitychange',() => { if (!document.hidden) check(); });
    setInterval(check,15*60_000);
    show();
    check();
  }).catch(() => status('暂时无法启用离线安装。可以继续打开本机照片。'));
}

let rendering;
let opening = false;
async function applyDirectory() {
  const root = library.current();
  byId('dir').value = root.id;
  byId('webWrite').hidden = !root.handle || await root.handle.queryPermission({mode:'readwrite'}) === 'granted';
  status(root.handle
    ? `${root.name} · ${byId('webWrite').hidden ? '已授权读写，回收站存放在本机' : '已授权预览，移动和恢复原片前需授权读写'}`
    : `${root.name} · 只读浏览。完整回收站请用支持文件夹读写的 Chrome 或 Edge。`);
  await rendering();
}

async function choose(action) {
  if (opening) return;
  opening = true;
  try {
    await action();
    await applyDirectory();
  } catch (error) {
    if (error.name !== 'AbortError') status('打开失败：'+error.message+'。如无法选择 SD 卡根目录，请打开 DCIM 文件夹。');
  } finally { opening = false; }
}

function start(scan) {
  rendering = scan;
  byId('body').innerHTML = '<div class="empty">打开 SD 卡的 DCIM 或电脑上的照片文件夹</div>';
  async function loadSample(){
    if(opening)return; opening=true;
    try {
      status('正在载入公开样片…');
      const names=['campus-01.jpg','campus-02.jpg','campus-03.jpg','campus-04.jpg','campus-05.jpg','campus-06.jpg'];
      const sample=await Promise.all(names.map(async (name,i)=>{
        let response=await fetch('../../media/ph/'+name);if(!response.ok)throw Error('样片加载失败');
        let file=new File([await response.blob()],name,{type:'image/jpeg',lastModified:Date.UTC(2026,11,7,10,0,i)});
        Object.defineProperty(file,'webkitRelativePath',{value:'公开样片/'+name});
        return file;
      }));
      await library.selectFiles(sample);await applyDirectory();
      status('作品集公开样片 · '+sample.length+' 张 · 只读演示');
    }catch(error){status('样片加载失败：'+error.message)}finally{opening=false}
  }
  byId('webPick').addEventListener('click',loadSample);
  byId('webFolder').addEventListener('change', event => {
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length) choose(() => library.selectFiles(files));
  });
  byId('webWrite').addEventListener('click',async () => {
    const root = library.current();
    if (!root?.handle) return;
    try {
      if (await root.handle.requestPermission({mode:'readwrite'}) === 'granted') {
        navigator.storage.persist?.().catch(() => {});
        await applyDirectory();
      } else status('浏览器未授予读写权限，可以继续预览和标记。');
    } catch (error) { status('授权失败：'+error.message); }
  });
  loadSample();
  trim('metadata',12000).catch(() => {});
}

window.jrWeb = {request,image,observeTrash,start,directory:() => library.current()?.id || ''};
const script = document.createElement('script');
script.src = './desktop-ui.js';
document.head.append(script);
