import {get, all, put, remove, batch} from './storage.js';
import {captureMetadata, fileMetadata} from './exif.js';

const ignored = new Set(['android','system volume information','nikon','movies','music','pictures','recycle']);
const formats = new Map([
  ['jpg','jpg'], ['jpeg','jpg'],
  ['nef','nef'], ['cr3','cr3'],
  ...['nrw','cr2','arw','dng','raf','orf','rw2','raw'].map(ext => [ext,'raw']),
]);
const formatter = new Intl.DateTimeFormat('sv-SE', {year:'numeric',month:'2-digit',day:'2-digit'});
const day = time => time ? formatter.format(time) : '未知日期';
const now = () => new Date().toLocaleString('sv-SE');
const expiry = 14 * 24 * 60 * 60 * 1000;
let selected = null;
let generation = 0;

export const current = () => selected;
export const keyFor = (item, root = selected) => JSON.stringify([root?.id,item.path,item.file.size,item.file.lastModified]);
const encode = string => Array.from(new TextEncoder().encode(string), byte => byte.toString(16).padStart(2,'0')).join('');
const fileFormat = item => item.kind === 'jpg' ? 'jpg' : 'raw';
const sameSnapshot = (a,b) => a.size === b.size && a.lastModified === b.lastModified;

function describe(path,file,handle,parent) {
  const name = path.split('/').at(-1);
  const dot = name.lastIndexOf('.');
  const ext = name.slice(dot+1).toLowerCase();
  const kind = dot > 0 && formats.get(ext);
  if (!kind || name.startsWith('.')) return null;
  const folder = path.slice(0,path.length-name.length).replace(/\/$/,'');
  return {path,folder,name,file,handle,parent,ext,kind,stem:name.slice(0,dot)};
}

async function* subfiles(handle, folder='') {
  for await (const [name,item] of handle.entries()) {
    if (name.startsWith('.') || (item.kind === 'directory' && ignored.has(name.toLowerCase()))) continue;
    const path = folder ? folder + '/' + name : name;
    if (item.kind === 'directory') yield* subfiles(item,path);
    else if (formats.has(name.split('.').at(-1).toLowerCase())) yield {item,path,parent:handle};
  }
}

async function readDir(handle) {
  const files = [];
  let queue = [];
  let pending = Promise.resolve([]);
  function read(batch) {
    return Promise.all(batch.map(async ({item,path,parent}) => {
      try { return describe(path,await item.getFile(),item,parent); } catch { return null; }
    }));
  }
  for await (const item of subfiles(handle)) {
    queue.push(item);
    if (queue.length >= 48) {
      const next = read(queue);
      files.push(...(await pending).filter(Boolean));
      pending = next;
      queue = [];
    }
  }
  files.push(...(await pending).filter(Boolean),...(await read(queue)).filter(Boolean));
  return files;
}

async function rootFor(handle) {
  for (const root of await all('roots')) {
    if (await root.handle.isSameEntry(handle)) return root;
  }
  const root = {id:crypto.randomUUID(),name:handle.name,handle};
  await put('roots',root.id,root);
  return root;
}

export async function selectHandle(handle) {
  const root = await rootFor(handle);
  await populate(root,await readDir(handle));
  await put('settings','lastRoot',root.id);
}

export async function reopen() {
  const id = await get('settings','lastRoot');
  const root = id && await get('roots',id);
  if (root && await root.handle.queryPermission({mode:'read'}) === 'granted') {
    await populate(root,await readDir(root.handle));
    return true;
  }
  return false;
}

export async function selectFiles(fileList) {
  const first = fileList[0];
  if (!first) return;
  const name = first.webkitRelativePath.split('/')[0] || '照片文件夹';
  const files = fileList.map(file => describe(file.webkitRelativePath.split('/').slice(1).join('/') || file.name,file))
    .filter(item => item && !item.folder.split('/').some(part => part.startsWith('.') || ignored.has(part.toLowerCase())));
  const sample = files.toSorted((a,b) => a.path.localeCompare(b.path))[0];
  const id = 'readonly:' + JSON.stringify([name,sample?.path,sample?.file.size,sample?.file.lastModified]);
  await populate({id,name,handle:null},files);
}

async function populate(root,files) {
  const token = ++generation;
  root.files = new Map(files.map(item => [item.path,item]));
  root.metadata = new Map();
  root.records = new Map();
  root.pending = true;
  selected = root;
  rebuild(root);
  setTimeout(() => enrich(root,token),250);
}

function rebuild(root) {
  const pairs = new Map();
  for (const item of root.files.values()) {
    const key = item.folder + '/' + item.stem;
    if (!pairs.has(key)) pairs.set(key,[]);
    pairs.get(key).push(item);
  }
  root.records = new Map();
  for (const [key, items] of pairs) {
    const fields = {};
    for (const item of items) {
      if (!fields[item.kind] || /^jpe?g$/.test(item.ext)) fields[item.kind] = item;
    }
    const main = fields.jpg || fields.nef || fields.cr3 || fields.raw;
    const raw = fields.nef || fields.cr3 || fields.raw;
    const id = encode(key);
    const ms = Math.max(...items.map(item => item.file.lastModified));
    const {stem,folder} = main;
    const record = {
      id,stem,folder,jpg:fields.jpg?.path || null,nef:fields.nef?.path || null,
      cr3:fields.cr3?.path || null,raw:fields.raw?.path || null,
      jpgSize:fields.jpg?.file.size || 0,rawSize:raw?.file.size || 0,
      size:items.reduce((sum,item) => sum+item.file.size,0),num:Number(/\d+$/.exec(stem)?.[0] ?? -1),
      mtime:ms/1000,ctime:ms/1000,shootTs:ms/1000,shootDate:day(ms),
      kind:raw ? (fields.jpg ? 'dual' : 'raw') : 'jpg',
      ...root.metadata.get(id),
    };
    for (const [field,item] of Object.entries(fields)) record[field+'Version'] = item.file.lastModified + ':' + item.file.size;
    root.records.set(id,record);
  }
}

async function enrich(root,token) {
  try {
    const records = [...root.records.values()];
    for (let i=0; i<records.length; i+=48) {
      if (token !== generation) return;
      const jobs = records.slice(i,i+48).map(rec => {
        const items = [rec.jpg,rec.nef,rec.cr3,rec.raw].filter(Boolean).map(path => root.files.get(path)).filter(Boolean);
        return {rec,items,key:JSON.stringify(items.map(item => keyFor(item,root)))};
      });
      const cached = await batch('metadata','readonly',table => jobs.map(job => table.get(job.key))).catch(() => []);
      const updates = [];
      for (let j=0; j<jobs.length && token === generation; j+=4) {
        await Promise.all(jobs.slice(j,j+4).map(async ({rec,items,key},offset) => {
          let metadata = cached[j+offset];
          if (!metadata) {
            metadata = {};
            for (const item of items) {
              const next = captureMetadata(await fileMetadata(item.file));
              metadata = {...next,...metadata};
              if (next.captureUs && next.cameraId) {
                metadata = {...metadata,...next};
                break;
              }
            }
            updates.push({key,metadata});
          }
          if (token !== generation) return;
          root.metadata.set(rec.id,metadata);
          if (root.records.has(rec.id)) Object.assign(root.records.get(rec.id),metadata);
        }));
      }
      if (updates.length) await batch('metadata','readwrite',table => updates.map(({key,metadata}) => table.put(metadata,key))).catch(() => {});
      if (updates.length) await new Promise(resolve => setTimeout(resolve,5));
    }
  } finally {
    root.pending = false;
  }
}

function bursts(records) {
  const groups = [];
  const last = new Map();
  const timed = records.filter(rec => rec.cameraId && rec.captureUs != null).sort((a,b) => a.captureUs-b.captureUs);
  for (const rec of timed) {
    const previous = last.get(rec.cameraId);
    if (previous && rec.captureUs - previous.time <= 2_000_000) {
      previous.ids.push(rec.id);
      previous.time = rec.captureUs;
    } else {
      const ids = [rec.id];
      last.set(rec.cameraId,{ids,time:rec.captureUs});
      groups.push(ids);
    }
  }
  return groups.filter(ids => ids.length >= 2);
}

export function scan(readyOnly) {
  if (!selected) return {pairs:[],bursts:[],exifPending:false};
  if (readyOnly && selected.pending) return {exifPending:true};
  const pairs = [...selected.records.values()];
  return {pairs,bursts:bursts(pairs),exifPending:selected.pending};
}

function planned(items) {
  const targets = new Map();
  for (const {id,target} of items) {
    const record = selected?.records.get(id);
    if (!record) continue;
    const raw = record.nef || record.cr3 || record.raw;
    const paths = [(target !== 'raw' && record.jpg),(target !== 'jpg' && raw)].filter(Boolean);
    for (const path of paths) if (selected.files.has(path)) targets.set(path,{item:selected.files.get(path),id});
  }
  return [...targets.values()];
}

export function estimate(items) {
  const targets = planned(items);
  return {count:targets.length,bytes:targets.reduce((sum,{item}) => sum+item.file.size,0)};
}

async function bin() {
  const opfs = await navigator.storage.getDirectory();
  return opfs.getDirectoryHandle('jr-recycle',{create:true});
}

async function missing(handle,name) {
  try { await handle.getFileHandle(name); return false; }
  catch (error) { if (error.name === 'NotFoundError') return true; throw error; }
}

async function copy(file,directory,name) {
  const handle = await directory.getFileHandle(name,{create:true});
  let writer;
  try {
    writer = await handle.createWritable();
    await file.stream().pipeTo(writer);
    if ((await handle.getFile()).size !== file.size) throw new Error('复制大小校验失败');
  } catch (error) {
    if (writer) await writer.abort().catch(() => {});
    await directory.removeEntry(name).catch(() => {});
    throw error;
  }
}

function mutate(action) {
  return navigator.locks ? navigator.locks.request('jr-original-file-mutation',action) : action();
}

export async function moveToTrash(items) {
  const root = selected;
  const targets = planned(items);
  const failed = [], entries = [];
  if (!targets.length) return {entries,failed};
  const op = crypto.randomUUID();
  return mutate(async () => {
    const writable = root.handle && await root.handle.queryPermission({mode:'readwrite'}) === 'granted';
    if (!writable) return {entries,failed:[{error:'请先点顶部「授权移动原片」，再移入回收站'}]};
    const directory = await bin();
    for (const {item,id} of targets) {
      const entry = {id:crypto.randomUUID(),root:root.id,orig:item.path,rel:item.path,
        folder:item.folder,name:item.name,group:op+':'+id,format:fileFormat(item),
        photoId:id,time:now(),created:Date.now(),size:item.file.size,mtime:item.file.lastModified};
      try {
        const fresh = await item.handle.getFile();
        if (!sameSnapshot(fresh,item.file)) throw new Error('原文件已变化，请重新打开目录');
        await copy(fresh,directory,entry.id);
        try { await put('trash',entry.id,entry); }
        catch (error) { await directory.removeEntry(entry.id).catch(() => {}); throw error; }
        // A recoverable copy and its record exist before touching the source file.
        if (!sameSnapshot(fresh,await item.handle.getFile())) throw new Error('复制期间原文件已变化，已保留原文件');
        await item.parent.removeEntry(item.name);
        root.files.delete(item.path);
        entries.push(entry);
      } catch (error) { failed.push({path:item.path,error:error.message}); }
    }
    rebuild(root);
    return {entries,failed};
  });
}

export async function trashFile(entryId) {
  const entry = await get('trash',entryId);
  if (!entry) return null;
  const file = await (await (await bin()).getFileHandle(entryId)).getFile();
  return {entry,file};
}

async function deleteBin(ids,expiredOnly=false) {
  const entries = (await all('trash')).filter(entry => ids === null || ids.has(entry.id));
  if (!entries.length) return {ok:[],fail:[]};
  const directory = await bin();
  const ok = [], fail = [];
  for (const entry of entries) {
    if (expiredOnly && Date.now() - entry.created < expiry) continue;
    try {
      await directory.removeEntry(entry.id).catch(error => { if (error.name !== 'NotFoundError') throw error; });
      await remove('trash',entry.id);
      ok.push(entry.id);
    } catch (error) { fail.push({id:entry.id,error:error.message}); }
  }
  return {ok,fail};
}

export const purge = (ids,allEntries) => mutate(() => deleteBin(allEntries ? null : new Set(ids)));

export async function trashGroups() {
  let entries = await all('trash');
  if (entries.some(entry => Date.now() - entry.created >= expiry)) {
    await mutate(() => deleteBin(null,true));
    entries = await all('trash');
  }
  const groups = new Map();
  for (const entry of entries.sort((a,b) => a.created-b.created)) {
    if (!groups.has(entry.group)) groups.set(entry.group,[]);
    groups.get(entry.group).push(entry);
  }
  return [...groups.values()].map(items => {
    const jpg = items.find(item => item.format === 'jpg');
    const raw = items.find(item => item.format === 'raw');
    const first = jpg || raw;
    return {id:items[0].id,ids:items.map(item => item.id),jpgId:jpg?.id,rawId:raw?.id,
      rel:items.length === 2 ? first.rel.replace(/\.[^.]+$/,'') : first.rel,
      orig:first.folder,time:first.time,days:Math.floor((Date.now()-first.created)/(24*60*60*1000)),
      size:items.reduce((sum,item) => sum+item.size,0)};
  });
}

async function directoryAt(root,folder) {
  let handle = root;
  for (const part of folder.split('/').filter(Boolean)) handle = await handle.getDirectoryHandle(part,{create:true});
  return handle;
}

async function availableName(dir,name) {
  const dot = name.lastIndexOf('.');
  const base = dot < 0 ? name : name.slice(0,dot);
  const ext = dot < 0 ? '' : name.slice(dot);
  let candidate = name;
  for (let i=1; !(await missing(dir,candidate)); i++) candidate = `${base}_${i}${ext}`;
  return candidate;
}

export function restore(ids) {
  return mutate(async () => {
    const ok = [], fail = [];
    for (const id of ids) {
      try {
        const stored = await trashFile(id);
        if (!stored) throw new Error('回收站文件已不存在');
        const {entry,file} = stored;
        const root = selected?.id === entry.root ? selected : await get('roots',entry.root);
        if (!root?.handle || await root.handle.queryPermission({mode:'readwrite'}) !== 'granted') {
          throw new Error('请先打开原文件夹并授权读写');
        }
        const dest = await directoryAt(root.handle,entry.folder);
        const name = await availableName(dest,entry.name);
        await copy(file,dest,name);
        if (root === selected) {
          const handle = await dest.getFileHandle(name);
          const item = describe(entry.folder ? entry.folder+'/'+name : name,await handle.getFile(),handle,dest);
          if (item) root.files.set(item.path,item);
        }
        await deleteBin(new Set([id]));
        ok.push(id);
      } catch (error) { fail.push({id,error:error.message}); }
    }
    if (selected) rebuild(selected);
    return {ok,fail};
  });
}

export async function exportPhotos(ids, destination) {
  const root = selected;
  if (!root) return {copied:[],failed:[],dest:destination.name};
  const copied = [], failed = [];
  for (const id of ids) {
    const record = root.records.get(id);
    if (!record) continue;
    for (const path of [record.jpg,record.nef,record.cr3,record.raw].filter(Boolean)) {
      const item = root.files.get(path);
      if (!item) continue;
      try {
        const folder = await directoryAt(destination,item.folder);
        await copy(item.file,folder,await availableName(folder,item.name));
        copied.push(path);
      } catch (error) { failed.push({stem:record.stem,error:error.message}); }
    }
  }
  return {copied,failed,dest:destination.name};
}

export async function loadMarks() {
  if (!selected) return {};
  const saved = await get('settings','marks:'+selected.id);
  if (saved) return saved;
  // Pick up marks left by the initial public trial.
  const result = {};
  try {
    const old = new Map(JSON.parse(localStorage.getItem('cc-demo-jr-marks-v1') || '[]'));
    for (const rec of selected.records.values()) {
      const file = selected.files.get(rec.jpg || rec.nef || rec.cr3 || rec.raw);
      const key = JSON.stringify([selected.name+'/'+file.path,file.file.size,file.file.lastModified]);
      if (old.get(key) === 'keep') result[rec.id] = {fav:true};
      else if (old.get(key) === 'skip') result[rec.id] = {webSkipped:true};
    }
  } catch {}
  return result;
}
