// Spojení se Supabase přes HTTP. Nic neví o obrazovce ani o místním úložišti.
export class CloudError extends Error { constructor(code, detail) { super(detail || code); this.code = code } }
const SESSION = 'fitness-denik-prihlaseni'

export function createCloud({url, key, fetch: f = (...a) => fetch(...a), storage = localStorage, lock = (n, fn) => navigator.locks ? navigator.locks.request(n, fn) : fn()}) {
  const read = () => { try { return JSON.parse(storage.getItem(SESSION)) } catch { return null } }
  const write = s => s ? storage.setItem(SESSION, JSON.stringify(s)) : storage.removeItem(SESSION)

  async function call(path, {method = 'GET', body, headers = {}, token, ms = 20000} = {}) {
    let r
    try { r = await f(url + path, {method, body, headers: {apikey: key, ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers}, signal: AbortSignal.timeout(ms), cache: 'no-store'}) }
    catch (e) { throw new CloudError('offline', String(e)) }
    if (r.ok) return r
    const text = await r.text().catch(() => ''); let info = {}; try { info = JSON.parse(text) } catch { /* není JSON */ }
    const status = info.error === 'Unauthorized' && /exp|jwt/i.test(info.message) ? 401 : +info.statusCode || r.status
    throw Object.assign(new CloudError(status === 401 ? 'login' : status === 429 ? 'rate_limited' : status === 413 ? 'too_large' : status === 404 ? 'not_found' : status >= 500 ? 'unavailable' : 'cloud', text.slice(0, 300)), {status, info})
  }
  const json = b => ({body: JSON.stringify(b), headers: {'Content-Type': 'application/json'}, method: 'POST'})
  async function auth(grant, body) {
    const s = await (await call('/auth/v1/token?grant_type=' + grant, json(body))).json()
    const kept = {access_token: s.access_token, refresh_token: s.refresh_token, expires: Date.now() + s.expires_in * 1000, uid: s.user.id, email: s.user.email}
    write(kept); return kept
  }
  // Obnovovací klíč jde použít jen jednou, proto si okna předávají zámek a session čtou znovu.
  const refresh = old => lock('fitness-prihlaseni', async () => {
    const s = read(); if (!s) throw new CloudError('login')
    if (s.access_token !== old) return s.access_token
    try { return (await auth('refresh_token', {refresh_token: s.refresh_token})).access_token }
    catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429) throw new CloudError('login', e.message); throw e }
  })
  async function authed(path, opt) {
    const s = read(); if (!s) throw new CloudError('login')
    const token = s.expires - Date.now() < 60000 ? await refresh(s.access_token) : s.access_token
    try { return await call(path, {...opt, token}) } catch (e) { if (e.code !== 'login') throw e; return call(path, {...opt, token: await refresh(token)}) }
  }
  const file = id => `/storage/v1/object/fotky/${read()?.uid}/${encodeURIComponent(id)}.jpg`

  return {
    session: read,
    async signIn(email, password) {
      try { return await auth('password', {email, password}) } catch (e) { if (e.status === 400 || e.status === 401 || e.status === 422) throw new CloudError('bad_login', e.message); throw e }
    },
    async signOut() { const s = read(); if (s) await call('/auth/v1/logout?scope=local', {method: 'POST', token: s.access_token}).catch(() => {}); write(null) },
    push: rows => authed('/rest/v1/rpc/push_records', json({rows})),
    pull: async (after, limit) => (await authed(`/rest/v1/records?select=key,data,changed,seq&seq=gt.${after}&order=seq.asc&limit=${limit}`)).json(),
    upload: (id, blob) => authed(file(id), {method: 'POST', body: blob, headers: {'Content-Type': 'image/jpeg', 'x-upsert': 'true'}, ms: 90000}),
    download: async id => (await authed(file(id).replace('/object/', '/object/authenticated/'), {ms: 90000})).blob(),
    remove: id => authed(file(id), {method: 'DELETE'}).catch(e => { if (e.code !== 'not_found' && e.info?.error !== 'not_found') throw e }),
  }
}
