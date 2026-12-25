// Úložiště v zařízení (IndexedDB). Každý záznam zná čas úpravy a jestli už je odeslaný.
// Klíče: "weights/<id>", "days/<datum>/<id jídla>", "settings". Smazaný záznam má data null.
import {LISTS, newId} from './store.js'

const done = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
const fail = e => { throw Object.assign(Error(String(e)), {code: e?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'local'}) }
const listOf = key => key.split('/')[0]

export async function localBackend({name = 'fitness-denik'} = {}) {
  const open = indexedDB.open(name, 1)
  open.onupgradeneeded = () => { const d = open.result; d.createObjectStore('records', {keyPath: 'key'}); d.createObjectStore('blobs', {keyPath: 'id'}); d.createObjectStore('meta') }
  let db
  try { db = await done(open) } catch (e) { fail(e) }
  db.onversionchange = () => db.close()
  const recs = new Map(), blobs = new Map(), urls = new Map(), watchers = {}, hooks = new Set()
  const bus = new BroadcastChannel(name)
  const tx = async (stores, fn) => {
    const t = db.transaction(stores, 'readwrite', {durability: 'strict'}), end = new Promise((res, rej) => { t.oncomplete = res; t.onabort = () => rej(t.error); t.onerror = () => rej(t.error) })
    end.catch(() => {})
    try { const v = await fn(...[].concat(stores).map(s => t.objectStore(s))); await end; return v } catch (e) { try { t.abort() } catch { /* už skončila */ } fail(e) }
  }
  const load = async () => {
    const t = db.transaction(['records', 'blobs']), [r, b] = await Promise.all([done(t.objectStore('records').getAll()), done(t.objectStore('blobs').getAll())])
    recs.clear(); r.forEach(x => recs.set(x.key, x)); blobs.clear(); b.forEach(x => blobs.set(x.id, x))
  }

  const build = l => {
    if (l !== 'days') return [...recs.values()].filter(r => r.data && r.key.startsWith(l + '/')).map(r => ({...r.data, id: r.key.slice(l.length + 1)}))
    const days = new Map()
    for (const r of recs.values()) if (r.data && r.key.startsWith('days/')) {
      const [, date, id] = r.key.split('/'); if (!days.has(date)) days.set(date, {id: date, date, entries: {}}); days.get(date).entries[id] = r.data
    }
    return [...days.values()]
  }
  const show = lists => lists.forEach(l => watchers[l]?.(l === 'settings' ? recs.get('settings')?.data || {} : build(l)))
  const spread = (keys, tell = true) => { show(new Set(keys.map(listOf))); if (tell) bus.postMessage({keys}) }

  // Zápis z tohohle zařízení: vždy o krok novější než to, co přepisuje, i když jdou hodiny pozadu.
  async function put(changes) {
    const now = Date.now(), rows = await tx('records', async s => {
      const out = []
      for (const [key, data] of changes) { const old = await done(s.get(key)), r = {key, data: data == null ? null : structuredClone(data), changed: Math.max(now, (old?.changed || 0) + 1), dirty: 1}; s.put(r); out.push(r) }
      return out
    })
    rows.forEach(r => recs.set(r.key, r)); spread(rows.map(r => r.key)); hooks.forEach(h => h())
  }
  bus.onmessage = async ({data: m}) => {
    try {
      if (m.wipe) { recs.clear(); blobs.clear(); return show([...LISTS, 'settings']) }
      const t = db.transaction(['records', 'blobs'])
      const got = await Promise.all([...m.keys.map(k => done(t.objectStore('records').get(k)).then(r => { if (r) recs.set(k, r) })), done(t.objectStore('blobs').getAll()).then(b => b.forEach(x => blobs.set(x.id, x)))])
      if (got) spread(m.keys, false)
    } catch (e) { console.error(e) }
  }

  const putBlob = async b => { await tx('blobs', s => { s.put(b) }); blobs.set(b.id, b) }
  let fetchBlob = null
  const b = {
    open: load, photos: async () => true,
    watch: (l, cb) => { watchers[l] = cb; show([l]) },
    watchSettings: cb => { watchers.settings = cb; show(['settings']) },
    exists: async (l, id) => l === 'days' ? build('days').some(d => d.id === id) : !!recs.get(`${l}/${id}`)?.data,
    set: (l, id, d) => l === 'days' ? b.merge(l, id, d) : put([[`${l}/${id}`, d]]),
    merge: (l, id, d) => put(Object.entries(d.entries).map(([e, v]) => [`days/${id}/${e}`, v])),
    del: (l, id) => put([[`${l}/${id}`, null]]),
    setSettings: s => put([['settings', s]]),
    upload: async blob => { const id = newId(); await putBlob({id, blob, state: 'new'}); return id },
    delAsset: async id => { URL.revokeObjectURL(urls.get(id)); urls.delete(id); await putBlob({id, blob: null, state: 'gone'}); hooks.forEach(h => h()) },
    /** Adresa fotky. Když v zařízení není, stáhne se a obrazovka se překreslí. */
    url(id) {
      if (urls.has(id)) return urls.get(id)
      const x = blobs.get(id)
      if (x?.blob) { urls.set(id, URL.createObjectURL(x.blob)); return urls.get(id) }
      if (!x && fetchBlob) {
        urls.set(id, '')
        fetchBlob(id).then(async blob => { await putBlob({id, blob, state: 'sent'}); urls.delete(id); show(['photos']) }).catch(() => setTimeout(() => { if (!urls.get(id)) urls.delete(id) }, 15000))
      }
      return ''
    },
    usage: async () => ({files: blobs.size, bytes: [...blobs.values()].reduce((s, x) => s + (x.blob?.size || 0), 0), maxBytes: fetchBlob ? 1e9 : null}),

    photoBlob: async id => blobs.get(id)?.blob || (fetchBlob ? fetchBlob(id) : Promise.reject(Error('chybí'))),
    // Pro propojení zařízení
    onWrite: f => hooks.add(f),
    onMissing: f => { fetchBlob = f },
    dirty: () => [...recs.values()].filter(r => r.dirty),
    blobs: state => [...blobs.values()].filter(x => x.state === state),
    blobSent: async id => { const x = blobs.get(id); if (x?.state === 'new') await putBlob({...x, state: 'sent'}) },
    blobForget: async id => { await tx('blobs', s => { s.delete(id) }); blobs.delete(id) },
    /** Označí za odeslané jen to, co se mezitím znovu nezměnilo. */
    async clean(rows) {
      const ok = await tx('records', async s => { const out = []; for (const r of rows) { const now = await done(s.get(r.key)); if (now && now.changed === r.changed) { now.dirty = 0; s.put(now); out.push(now) } } return out })
      ok.forEach(r => recs.set(r.key, r))
    },
    /** Přijme změny ze serveru. Novější místní úprava zůstává. */
    async apply(rows) {
      const got = await tx('records', async s => { const out = []; for (const {key, data, changed} of rows) { const old = await done(s.get(key)); if (!old || changed > old.changed) { const r = {key, data, changed, dirty: 0}; s.put(r); out.push([r, old]) } } return out })
      got.forEach(([r]) => recs.set(r.key, r))
      // Fotka smazaná jinde zmizí i odsud.
      for (const [r, old] of got) if (!r.data && old?.data?.assetId && blobs.has(old.data.assetId)) { URL.revokeObjectURL(urls.get(old.data.assetId)); urls.delete(old.data.assetId); await b.blobForget(old.data.assetId) }
      if (got.length) spread(got.map(([r]) => r.key))
    },
    meta: { get: k => done(db.transaction('meta').objectStore('meta').get(k)), set: (k, v) => tx('meta', s => { s.put(v, k) }) },
    records: () => [...recs.values()], putMany: put, putBlob,
    async wipe() { await tx(['records', 'blobs', 'meta'], (a, c, d) => { a.clear(); c.clear(); d.clear() }); recs.clear(); blobs.clear(); urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); show([...LISTS, 'settings']); bus.postMessage({wipe: true}) },
    close: () => { bus.close(); db.close() },
  }
  await load()
  return b
}
