/* 3D आइटम: डाउनलोड, फ़ोन में सहेजना (IndexedDB) और रेंडरर के लिए लोड करना */
(function () {
  'use strict';
  const RAW = 'https://raw.githubusercontent.com/adminboys132-lang/Car/main/';
  let db = null, have = new Set();
  const cache = new WeakMap(); // renderer -> Map(id -> model | null)
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = mode => db.transaction('files', mode).objectStore('files');
  const Shop = { config: () => ({}), busy: new Set() };

  Shop.ready = (async () => {
    try {
      const open = indexedDB.open('passfire', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      db = await req(open);
      have = new Set(await req(tx('readonly').getAllKeys()));
    } catch (e) { db = null; }
  })();
  const memory = new Map();
  Shop.find = id => Store.catalog(Shop.config()).find(i => i.id === id);
  Shop.downloaded = item => item.builtin || have.has(item.file) || memory.has(item.file);
  Shop.download = async item => {
    if (Shop.downloaded(item)) return;
    const r = await fetch(RAW + item.file);
    if (!r.ok) throw new Error('डाउनलोड नहीं हुआ (' + r.status + '), थोड़ी देर बाद फिर करें');
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 12e6) throw new Error('फ़ाइल बहुत बड़ी है');
    GLB.parse(buf); // खराब फ़ाइल सहेजी न जाए
    await Shop.ready;
    if (db) { await req(tx('readwrite').put(buf, item.file)); have.add(item.file); } else memory.set(item.file, buf);
  };
  async function bytes(item) {
    if (item.builtin) return (await fetch(item.file)).arrayBuffer();
    await Shop.download(item);
    return memory.get(item.file) || req(tx('readonly').get(item.file));
  }
  /* तुरंत मॉडल देता है या null; लोड पीछे चलता है */
  Shop.model = (renderer, id) => {
    let map = cache.get(renderer);
    if (!map) cache.set(renderer, map = new Map());
    if (map.has(id)) return map.get(id);
    const item = Shop.find(id);
    if (!item || !item.file) return null;
    map.set(id, null);
    bytes(item).then(b => renderer.loadModel(GLB.parse(b))).then(m => map.set(id, m)).catch(() => setTimeout(() => map.delete(id), 15000));
    return null;
  };
  Shop.url = path => path.startsWith('config/') ? RAW + path : path;
  window.Shop = Shop;
})();
