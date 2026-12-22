const text = new TextDecoder('ascii');

function readTiff(view, start) {
  const order = view.getUint16(start);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return null;
  const get16 = pos => view.getUint16(pos, little);
  const get32 = pos => view.getUint32(pos, little);
  if (get16(start + 2) !== 42) return null;
  const tags = new Map();
  const previews = [];
  const visited = new Set();
  const wanted = new Set([271, 272, 306, 33434, 33437, 34855, 36867, 37521, 37386, 42033, 50735]);

  function section(offset) {
    if (!offset || visited.has(offset) || visited.size >= 10) return;
    visited.add(offset);
    const base = start + offset;
    if (base + 2 > view.byteLength) return;
    const count = get16(base);
    if (count > 512 || base + 2 + count * 12 + 4 > view.byteLength) return;
    let exif = 0, jpegOffset = 0, jpegLength = 0;
    for (let i = 0; i < count; i++) {
      const entry = base + 2 + i * 12;
      const tag = get16(entry);
      const type = get16(entry + 2);
      const entries = get32(entry + 4);
      const size = ({2: 1, 3: 2, 4: 4, 5: 8})[type] || 0;
      if (!size || !entries || entries > 1024) continue;
      const bytesAt = entries * size <= 4 ? entry + 8 : start + get32(entry + 8);
      if (bytesAt + entries * size > view.byteLength) continue;
      let value;
      if (type === 2) value = text.decode(new Uint8Array(view.buffer, bytesAt, entries)).replace(/\0.*$/s, '').trim();
      if (type === 3) value = get16(bytesAt);
      if (type === 4) value = get32(bytesAt);
      if (type === 5) value = get32(bytesAt) / get32(bytesAt + 4);
      if (wanted.has(tag) && value && !tags.has(tag)) tags.set(tag, value);
      if (tag === 34665) exif = value;
      if (tag === 513) jpegOffset = value;
      if (tag === 514) jpegLength = value;
      if (tag === 330 && type === 4) {
        for (let sub = 0; sub < Math.min(entries, 8); sub++) section(get32(bytesAt + sub * 4));
      }
    }
    if (jpegOffset && jpegLength) previews.push({offset: start + jpegOffset, length: jpegLength});
    section(exif);
    section(get32(base + 2 + count * 12));
  }
  section(get32(start + 4));
  return {tags, previews};
}

export async function fileMetadata(file) {
  try {
    const jpeg = /\.jpe?g$/i.test(file.name);
    let view = new DataView(await file.slice(0, (jpeg ? 16 : 160) * 1024).arrayBuffer());
    if (view.byteLength < 8) return null;
    if (view.getUint16(0) !== 0xffd8) return readTiff(view, 0);
    for (let offset = 2; offset + 10 <= view.byteLength;) {
      const marker = view.getUint16(offset);
      if (marker === 0xffda || marker === 0xffd9 || (marker & 0xff00) !== 0xff00) break;
      if (marker === 0xffff) { offset++; continue; }
      const length = view.getUint16(offset + 2);
      if (length < 2) break;
      if (offset + length + 12 > view.byteLength && view.byteLength < Math.min(file.size,160*1024)) {
        view = new DataView(await file.slice(0,160*1024).arrayBuffer());
      }
      if (offset + length + 2 > view.byteLength) break;
      if (marker === 0xffe1 && view.getUint32(offset + 4) === 0x45786966 && view.getUint16(offset + 8) === 0) {
        return readTiff(view, offset + 10);
      }
      offset += length + 2;
    }
  } catch {}
  return null;
}

export function captureMetadata(result) {
  if (!result) return {};
  const {tags} = result;
  const output = {};
  const reported = tags.get(36867) || tags.get(306);
  const fields = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(reported || '');
  if (fields) {
    const subsecond = String(tags.get(37521) || '');
    const micros = /^\d+$/.test(subsecond) ? Number(subsecond.slice(0, 6).padEnd(6, '0')) : 0;
    const [,year,month,day,hour,minute,second] = fields.map(Number);
    const date = new Date(year, month - 1, day, hour, minute, second);
    if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) {
      if (year >= 2024) {
        output.shootTs = date.getTime() / 1000 + micros / 1_000_000;
        output.shootDate = fields.slice(1, 4).join('-');
        if (tags.get(36867)) output.captureUs = date.getTime() * 1000 + micros;
      } else {
        output.shootTs = 0;
        output.shootDate = '未知日期';
      }
    }
  }
  const serial = String(tags.get(42033) || tags.get(50735) || '').toLowerCase();
  if (tags.get(271) && tags.get(272) && /[1-9a-z]/.test(serial) && !/^(unknown|none|n\/a|na|null)$/.test(serial)) {
    output.cameraId = [tags.get(271), tags.get(272), serial].join('\0').toLowerCase();
  }
  for (const [name, tag] of [['iso',34855], ['fnum',33437], ['focal',37386], ['shutter',33434]]) {
    if (Number.isFinite(tags.get(tag))) output[name] = tags.get(tag);
  }
  return output;
}

export async function embeddedJpeg(file) {
  const meta = await fileMetadata(file);
  const previews = (meta?.previews || []).filter(({offset,length}) =>
    length > 0 && length <= 24 * 1024 * 1024 && offset + length <= file.size);
  for (const {offset,length} of previews.sort((a,b) => b.length - a.length)) {
    const blob = file.slice(offset, offset + length, 'image/jpeg');
    const marker = new DataView(await blob.slice(0, 2).arrayBuffer());
    if (marker.byteLength === 2 && marker.getUint16(0) === 0xffd8) return blob;
  }
  // Some cameras store a JPEG near the beginning or end without a TIFF offset.
  const limit = 6 * 1024 * 1024;
  for (const start of new Set([0, Math.max(limit, file.size - limit)])) {
    if (start >= file.size) continue;
    const bytes = new Uint8Array(await file.slice(start, start + limit).arrayBuffer());
    let found = -1, bestStart = -1, bestLength = 0;
    for (let i = 0; i + 1 < bytes.length; i++) {
      if (bytes[i] !== 255) continue;
      if (bytes[i + 1] === 216 && bytes[i + 2] === 255) found = i;
      else if (found >= 0 && bytes[i + 1] === 217) {
        const length = i + 2 - found;
        if (length > bestLength) { bestStart = found; bestLength = length; }
        found = -1;
      }
    }
    if (bestLength) return file.slice(start + bestStart, start + bestStart + bestLength, 'image/jpeg');
  }
  throw new Error('RAW 没有可读取的内嵌预览');
}
