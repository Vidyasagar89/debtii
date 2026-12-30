// IndexedDB wrapper. people: {id,name}; txns: {id,personId,date,amount,description}
// amount sign: positive = paid/credit (reduces owed), negative = borrowed/debit (increases owed)
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('debtii', 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    d.createObjectStore('people', { keyPath: 'id', autoIncrement: true });
    d.createObjectStore('txns', { keyPath: 'id', autoIncrement: true }).createIndex('personId', 'personId');
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const run = async (store, mode, fn) => {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode); const s = Array.isArray(store) ? store.map(n => t.objectStore(n)) : t.objectStore(store);
    let out; try { out = fn(s); } catch (e) { rej(e); return; }
    t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error);
  });
};
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const all = async (store) => { const d = await open(); return req(d.transaction(store).objectStore(store).getAll()); };
export const put = (store, v) => run(store, 'readwrite', s => s.put(v));
export const del = (store, id) => run(store, 'readwrite', s => s.delete(id));
export const delPerson = (id) => run(['people', 'txns'], 'readwrite', ([p, t]) => {
  p.delete(id);
  t.index('personId').openCursor(IDBKeyRange.only(id)).onsuccess = e => { const c = e.target.result; if (c) { c.delete(); c.continue(); } };
});
export const replaceAll = (people, txns) => run(['people', 'txns'], 'readwrite', ([p, t]) => {
  p.clear(); t.clear(); people.forEach(x => p.put(x)); txns.forEach(x => t.put(x));
});
