// Jediné místo, které čte a zapisuje data.
import {dayEntries} from './calc.js'

export const LISTS = ['weights', 'workouts', 'days', 'foods', 'recipes', 'exercises', 'photos', 'plans']
const sleep = ms => new Promise(r => setTimeout(r, ms))
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

const MESSAGES = {
  quota_exceeded: 'Úložiště je plné. Smaž starší záznamy a zkus to znovu.',
  quota_or_state: 'Úložiště fotek je plné. Smaž některé fotky a zkus to znovu.',
  too_large: 'Soubor je moc velký.',
  unsupported_type: 'Tenhle typ souboru uložit nejde.',
  rate_limited: 'Ukládáš moc rychle za sebou. Chvilku počkej.',
  resource_exhausted: 'Ukládáš moc rychle za sebou. Chvilku počkej.',
  local: 'Do zařízení se nepodařilo uložit. Zavři aplikaci, otevři ji znovu a zkus to ještě jednou.',
  offline: 'Nejsi připojený k internetu.',
  login: 'Přihlášení vypršelo. Přihlas se znovu.',
  bad_login: 'E-mail nebo heslo nesedí.',
  other_user: 'V tomhle zařízení jsou data jiného účtu. Nejdřív ten účet odhlas.',
  bad_backup: 'Tohle není záloha z Fitness deníku.',
  cloud: 'Server změnu nepřijal. Zkus to za chvíli znovu.',
  loading: 'Data se ještě načítají. Zkus to za chvilku.',
  no_photos: 'Fotky tady ukládat nejde.',
}
export const errorText = e => MESSAGES[e?.code] || 'Nepodařilo se to. Zkus to znovu.'

export function createStore(backend) {
  const state = {...Object.fromEntries(LISTS.map(l => [l, []])), settings: {}}
  const subs = new Set(), queues = new Map(), loaded = new Set()
  const store = {state, status: 'loading', loadError: null, slow: false, canPhoto: false, ready: false}
  const emit = () => subs.forEach(f => f())
  const setStatus = s => { store.status = s; emit() }
  store.subscribe = f => { subs.add(f); return () => subs.delete(f) }

  store.start = () => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { store.slow = true; emit() }, 10000)
    const fail = e => { clearTimeout(timer); store.loadError = e; emit(); reject(e) }
    const got = (key, value, confirmed) => {
      state[key] = value
      if (confirmed) loaded.add(key)
      if (!store.ready && loaded.size === LISTS.length + 1) {
        clearTimeout(timer); store.ready = true; store.slow = false; store.status = 'idle'; resolve()
      }
      emit()
    }
    backend.open().then(() => {
      for (const l of LISTS) backend.watch(l, (docs, ok = true) => got(l, docs, ok), fail)
      backend.watchSettings((s, ok = true) => got('settings', s || {}, ok), fail)
      backend.photos().then(v => { store.canPhoto = v; emit() })
    }).catch(fail)
  })

  // Jeden zápis na dokument najednou. Čekající přepsání celého dokumentu se slučují.
  let active = 0
  function enqueue(key, job, replaceable) {
    const q = queues.get(key) || []
    queues.set(key, q)
    const last = q.at(-1)
    if (replaceable && last?.replaceable && !last.running) { last.job = job; return last.promise }
    const item = {job, replaceable, running: false}
    item.promise = new Promise((res, rej) => { item.res = res; item.rej = rej })
    q.push(item)
    if (q.length === 1) pump(key, q)
    return item.promise
  }
  async function pump(key, q) {
    active++; setStatus('saving')
    let failed = false
    while (q.length) {
      const item = q[0]; item.running = true
      try { item.res(await attempt(item.job)); failed = false } catch (e) { failed = true; item.rej(e) }
      q.shift()
    }
    queues.delete(key); active--
    if (failed) setStatus('error'); else if (!active) setStatus('saved')
  }
  async function attempt(job) {
    try { return await job() } catch (e) {
      if (!['unavailable', 'store_unavailable'].includes(e?.code)) throw e
      await sleep(backend.retryMs ?? 600 + Math.random() * 600); return job()
    }
  }
  const needReady = () => { if (!store.ready) throw Object.assign(Error('loading'), {code: 'loading'}) }

  store.save = async (list, id, data) => { needReady(); return enqueue(list + '/' + id, () => backend.set(list, id, data), true) }
  store.remove = async (list, id) => { needReady(); return enqueue(list + '/' + id, () => backend.del(list, id), false) }
  store.saveSettings = async data => { needReady(); return enqueue('settings', () => backend.setSettings(data), true) }

  store.entries = date => dayEntries(state.days.find(d => d.id === date))
  const patchDay = async (date, entries) => {
    needReady()
    return enqueue('days/' + date, async () =>
      await backend.exists('days', date) ? backend.merge('days', date, {entries}) : backend.set('days', date, {date, entries}), false)
  }
  store.addEntries = async (date, items) => {
    const at = Date.now(), rows = items.map((x, i) => [newId() + i, {...x, at: at + i}])
    await patchDay(date, Object.fromEntries(rows)); return rows.map(r => r[0])
  }
  store.updateEntry = (date, id, entry) => patchDay(date, {[id]: entry})
  store.removeEntry = (date, id) => patchDay(date, {[id]: null})

  store.addPhoto = async (blob, meta) => {
    needReady()
    if (!store.canPhoto) throw Object.assign(Error('no_photos'), {code: 'no_photos'})
    const assetId = await attempt(() => backend.upload(blob)), id = newId()
    try { await store.save('photos', id, {...meta, assetId}) } catch (e) { await backend.delAsset(assetId).catch(() => {}); throw e }
    return id
  }
  store.removePhoto = async id => {
    const p = state.photos.find(x => x.id === id)
    if (!p) return
    await store.remove('photos', id); await attempt(() => backend.delAsset(p.assetId))
  }
  store.photoUrl = p => backend.url(p.assetId)
  store.usage = () => backend.usage()
  return store
}

/** Náhrada pro testy a místní náhled. Nic neukládá natrvalo. */
export function memoryBackend(seed = {}) {
  const data = Object.fromEntries(LISTS.map(l => [l, new Map(Object.entries(seed[l] || {}))]))
  let settings = seed.settings || {}, fails = [], running = 0
  const watchers = {}, assets = new Map()
  const push = l => watchers[l]?.([...data[l]].map(([id, d]) => ({...structuredClone(d), id})))
  const write = async fn => {
    b.maxParallel = Math.max(b.maxParallel, ++running); b.writes++
    try { await sleep(b.delay); const c = fails.shift(); if (c) throw Object.assign(Error(c), {code: c}); fn() } finally { running-- }
  }
  const b = {
    delay: 0, writes: 0, maxParallel: 0, retryMs: 1, assets,
    fail: (n, code) => { fails = Array(n).fill(code) },
    open: async () => {}, photos: async () => true,
    watch: (l, cb) => { watchers[l] = cb; push(l) },
    watchSettings: cb => { watchers.settings = cb; cb(settings) },
    exists: async (l, id) => data[l].has(id),
    set: (l, id, d) => write(() => { data[l].set(id, structuredClone(d)); push(l) }),
    merge: (l, id, d) => write(() => { const o = data[l].get(id); data[l].set(id, {...o, entries: {...o.entries, ...structuredClone(d.entries)}}); push(l) }),
    del: (l, id) => write(() => { data[l].delete(id); push(l) }),
    setSettings: s => write(() => { settings = s; watchers.settings(s) }),
    upload: async blob => { const id = newId(); assets.set(id, {url: URL.createObjectURL(blob), size: blob.size}); return id },
    delAsset: async id => { assets.delete(id) },
    url: id => assets.get(id)?.url || '',
    usage: async () => ({files: assets.size, bytes: [...assets.values()].reduce((s, a) => s + a.size, 0), maxFiles: 1000, maxBytes: 1e9}),
  }
  return b
}
