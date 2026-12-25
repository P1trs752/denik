// Propojení zařízení: odesílá místní změny a stahuje cizí. Místní zápis na síť nikdy nečeká.
const PAGE = 500, BATCH = 200
export function createSync({backend, cloud, wait = 1200, every = 20000, lock = (n, fn) => navigator.locks ? navigator.locks.request(n, fn) : fn()}) {
  const subs = new Set()
  const s = {
    status: cloud ? (cloud.session() ? 'idle' : 'out') : 'none', error: null, photoError: null, last: null,
    get email() { return cloud?.session()?.email || '' },
    pending: () => backend.dirty().length + backend.blobs('gone').length,
    subscribe: f => { subs.add(f); return () => subs.delete(f) },
  }
  const set = (status, error = null) => { s.status = status; s.error = error; subs.forEach(f => f()) }

  async function files() {
    s.photoError = null
    for (const b of backend.blobs('new')) {
      try { await cloud.upload(b.id, b.blob); await backend.blobSent(b.id) } catch (e) { if (['offline', 'login'].includes(e.code)) throw e; s.photoError = e; break }
    }
    for (const b of backend.blobs('gone')) {
      try { await cloud.remove(b.id); await backend.blobForget(b.id) } catch (e) { if (['offline', 'login'].includes(e.code)) throw e; s.photoError = e; break }
    }
  }
  async function pull() {
    for (;;) {
      const rows = await cloud.pull(await backend.meta.get('cursor') || 0, PAGE)
      if (rows.length) { await backend.apply(rows); await backend.meta.set('cursor', rows.at(-1).seq) }
      if (rows.length < PAGE) return
    }
  }
  // Záznam fotky počká, dokud není odeslaný její soubor.
  const ready = () => { const waiting = new Set(backend.blobs('new').map(b => b.id)); return backend.dirty().filter(r => !waiting.has(r.data?.assetId)) }

  async function cycle() {
    const uid = cloud.session()?.uid; if (!uid) return set('out')
    const owner = await backend.meta.get('uid')
    if (owner && owner !== uid) throw Object.assign(Error('other_user'), {code: 'other_user'})
    if (!owner) await backend.meta.set('uid', uid)
    await files(); await pull()
    for (let i = 0, rows; i < 50 && (rows = ready().slice(0, BATCH)).length; i++) {
      await cloud.push(rows.map(({key, data, changed}) => ({key, data, changed}))); await backend.clean(rows)
    }
    await pull(); s.last = Date.now()
  }
  let running = null, again = false, timer
  s.run = () => {
    if (!cloud) return Promise.resolve()
    if (!cloud.session()) { if (s.status !== 'out') set('out'); return Promise.resolve() } // odhlášeno třeba v jiném okně
    if (running) { again = true; return running }
    set('syncing')
    running = (async () => {
      try { do { again = false; await lock('fitness-propojeni', cycle) } while (again); set(cloud.session() ? 'idle' : 'out') }
      catch (e) { if (e.code !== 'offline') console.error(e); set(e.code === 'offline' ? 'offline' : e.code === 'login' ? 'login' : 'error', e) }
      finally { running = null }
    })()
    return running
  }
  s.kick = () => { clearTimeout(timer); timer = setTimeout(s.run, wait) }
  s.start = () => {
    if (!cloud) return
    backend.onWrite(() => { subs.forEach(f => f()); s.kick() })
    if (cloud.session()) backend.onMissing(cloud.download)
    addEventListener('online', s.run)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' || s.pending()) s.run() })
    setInterval(() => { if (document.visibilityState === 'visible' && s.status !== 'login') s.run() }, every)
    s.run()
  }
  s.signIn = async (email, password) => {
    const was = await backend.meta.get('uid'), now = await cloud.signIn(email, password)
    if (was && was !== now.uid) { await cloud.signOut(); set('out'); throw Object.assign(Error('other_user'), {code: 'other_user'}) }
    backend.onMissing(cloud.download); await s.run()
  }
  /** Odhlásí a smaže data z tohohle zařízení. Na serveru zůstávají. */
  s.signOut = async () => { clearTimeout(timer); await running; await cloud.signOut(); backend.onMissing(null); await backend.wipe(); set('out') }
  return s
}
