import {embeddedJpeg} from './exif.js';

self.onmessage = async ({data}) => {
  const {id, file, raw, full} = data;
  try {
    const source = raw ? await embeddedJpeg(file) : file;
    if (full) {
      self.postMessage({id, blob:source});
      return;
    }
    let bitmap;
    try {
      // Request a small decoded bitmap for camera JPEGs before drawing to canvas.
      const options = {imageOrientation:'from-image'};
      if (source.size > 300000) {
        options.resizeWidth = 400;
        options.resizeQuality = 'low';
      }
      bitmap = await createImageBitmap(source, options);
      const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      self.postMessage({id, blob:await canvas.convertToBlob({type:'image/jpeg', quality:.79})});
    } finally {
      bitmap?.close();
    }
  } catch (error) {
    self.postMessage({id,error:error.message});
  }
};
