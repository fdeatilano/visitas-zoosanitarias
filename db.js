/* Almacenamiento local (IndexedDB). Todo funciona sin conexión. */
const DB = (() => {
  const NAME = 'visitas-zoo';
  const VERSION = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('farms')) db.createObjectStore('farms', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('inspections')) {
          const s = db.createObjectStore('inspections', { keyPath: 'id' });
          s.createIndex('farmId', 'farmId');
        }
        if (!db.objectStoreNames.contains('photos')) {
          const s = db.createObjectStore('photos', { keyPath: 'id' });
          s.createIndex('inspectionId', 'inspectionId');
        }
        if (!db.objectStoreNames.contains('pdfs')) db.createObjectStore('pdfs', { keyPath: 'inspectionId' });
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }

  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let result;
      Promise.resolve(fn(s)).then(r => { result = r; });
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  return {
    get: (store, key) => tx(store, 'readonly', s => req2p(s.get(key))),
    all: (store) => tx(store, 'readonly', s => req2p(s.getAll())),
    put: (store, obj) => tx(store, 'readwrite', s => req2p(s.put(obj))),
    del: (store, key) => tx(store, 'readwrite', s => req2p(s.delete(key))),
    byIndex: (store, index, value) => tx(store, 'readonly', s => req2p(s.index(index).getAll(value))),
    async getSetting(key, def) {
      const r = await this.get('settings', key);
      return r ? r.value : def;
    },
    setSetting: (key, value) => DB.put('settings', { key, value })
  };
})();

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
