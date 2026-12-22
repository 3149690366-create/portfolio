let opening;
function database() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('cc-portfolio-demo-jr', 1);
    request.onupgradeneeded = () => {
      for (const name of ['settings', 'roots', 'trash', 'thumbs', 'metadata']) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function operation(store, mode, perform) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = perform(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || request.error || new Error('本机存储写入中断'));
  });
}

export const get = (store, key) => operation(store, 'readonly', table => table.get(key));
export const all = store => operation(store, 'readonly', table => table.getAll());
export const put = (store, key, value) => operation(store, 'readwrite', table => table.put(value, key));
export const remove = (store, key) => operation(store, 'readwrite', table => table.delete(key));
export async function batch(store, mode, perform) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const requests = perform(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(requests.map(request => request.result));
    transaction.onabort = () => reject(transaction.error);
  });
}
export async function trim(store, max) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite');
    const table = transaction.objectStore(store);
    const request = table.count();
    request.onsuccess = () => {
      let excess = request.result - max;
      if (excess <= 0) return;
      const cursor = table.openKeyCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (item && excess > 0) {
          table.delete(item.primaryKey);
          excess--;
          item.continue();
        }
      };
    };
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}
