// Záloha všech záznamů i fotek do jednoho souboru a obnova z něj.
import {LISTS} from './store.js'
const KEY = new RegExp(`^(settings|days/\\d{4}-\\d\\d-\\d\\d/[\\w-]{1,60}|(${LISTS.filter(l => l !== 'days').join('|')})/[\\w-]{1,80})$`)
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob) })

export async function makeBackup(backend) {
  const records = backend.records().filter(r => r.data).map(({key, data}) => ({key, data}))
  const parts = [`{"app":"fitness-denik","version":1,"created":${JSON.stringify(new Date().toISOString())},"records":${JSON.stringify(records)},"photos":[`]
  let missing = 0, n = 0
  for (const r of records) {
    const id = r.data.assetId; if (!id) continue
    const blob = await backend.photoBlob(id).catch(() => null)
    if (blob) parts.push(`${n++ ? ',' : ''}${JSON.stringify({id, data: await b64(blob)})}`); else missing++
  }
  parts.push(']}'); return {blob: new Blob(parts, {type: 'application/json'}), records: records.length, photos: n, missing}
}
/** Doplní, co v zařízení chybí. Nic nepřepíše. */
export async function restoreBackup(backend, file) {
  let d; try { d = JSON.parse(await file.text()) } catch { d = null }
  if (d?.app !== 'fitness-denik' || !Array.isArray(d.records)) throw Object.assign(Error('bad_backup'), {code: 'bad_backup'})
  const have = new Set(backend.records().filter(r => r.data).map(r => r.key))
  const add = d.records.filter(r => typeof r?.key === 'string' && KEY.test(r.key) && r.data && typeof r.data === 'object' && !have.has(r.key))
  const files = new Map((d.photos || []).map(p => [p.id, p.data])), ok = []
  for (const r of add) {
    const id = r.data.assetId
    if (r.key.startsWith('photos/')) { if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || !files.has(id)) continue; await backend.putBlob({id, blob: await (await fetch('data:image/jpeg;base64,' + files.get(id))).blob(), state: 'new'}) }
    ok.push([r.key, r.data])
  }
  if (ok.length) await backend.putMany(ok)
  return {added: ok.length, kept: d.records.length - add.length, skipped: add.length - ok.length}
}
