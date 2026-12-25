import {localDate, addDays} from './calc.js'
import {createStore, memoryBackend, errorText} from './store.js'
import {localBackend} from './local.js'
import {createCloud} from './cloud.js'
import {createSync} from './sync.js'
import {SUPABASE_URL, SUPABASE_KEY} from './config.js'
import {openAccount, syncLabel} from './account.js'
import {dayName, longDate, icon, iconBtn, toast} from './ui.js'
import * as today from './today.js'
import * as training from './training.js'
import * as food from './food.js'
import * as progress from './progress.js'
import * as photos from './photos.js'

const VIEWS = {dnes: ['today', 'Dnes', today], trenink: ['training', 'Trénink', training], jidlo: ['food', 'Jídlo', food], progres: ['progress', 'Progres', progress], fotky: ['photos', 'Fotky', photos]}
const NAMES = {today: 'dnes', training: 'trenink', food: 'jidlo', progress: 'progres', photos: 'fotky'}
const $ = id => document.getElementById(id), local = ['localhost', '127.0.0.1'].includes(location.hostname)
const query = new URLSearchParams(location.search), demo = local && query.has('demo'), test = local && query.has('test')
let backend
try { backend = demo ? Object.assign(memoryBackend((await import('./demo.js')).default), {dirty: () => [], blobs: () => [], onWrite() {}, records: () => []}) : await localBackend({name: test ? 'fitness-denik-test' : 'fitness-denik'}) }
catch (e) { console.error(e); $('view').innerHTML = '<section class="w"><h1>V tomhle okně nejde ukládat</h1><p>Prohlížeč nepovolil úložiště. Otevři aplikaci mimo anonymní okno.</p></section>'; throw e }
const store = createStore(backend)
const sync = createSync({backend, cloud: SUPABASE_URL && !demo && !test ? createCloud({url: SUPABASE_URL, key: SUPABASE_KEY}) : null})
let opening = localDate(), queued = false
const ctx = {store, sync, backend, day: opening, view: 'dnes', go: v => { location.hash = NAMES[v] || v }, render: () => { if (!queued) { queued = true; setTimeout(() => { queued = false; draw() }) } }}
if (local) Object.assign(window, {ctx, backend})

$('nav').innerHTML = Object.entries(VIEWS).map(([id, [ic, name]]) => `<a href="#${id}" data-v="${id}">${icon(ic)}<span>${name}</span></a>`).join('')
$('acc').innerHTML = icon('gear'); $('acc').onclick = () => openAccount(ctx)
const route = () => { const v = location.hash.slice(1); ctx.view = VIEWS[v] ? v : 'dnes'; scrollTo(0, 0); ctx.render() }
addEventListener('hashchange', route)
const setDay = d => { ctx.day = d > localDate() ? localDate() : d; ctx.render() }

function showStatus() {
  const st = $('status'); st.textContent = store.status === 'error' ? 'Poslední změna se neuložila' : syncLabel(sync) || {saving: 'Ukládám…', saved: 'Uloženo'}[store.status] || ''; st.className = store.status === 'error' || ['login', 'error'].includes(sync.status) ? 'error' : ''
}
function draw() {
  document.querySelectorAll('#nav a').forEach(a => a.dataset.v === ctx.view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))
  const dated = ['dnes', 'jidlo'].includes(ctx.view), bar = $('day'); bar.hidden = !dated || !store.ready
  if (dated && document.activeElement?.id !== 'day-in') {
    bar.innerHTML = `${iconBtn('left', 'Předchozí den', 'data-n="-1"')}<label><b>${dayName(ctx.day)}</b><span>${longDate(ctx.day)}</span><input type="date" id="day-in" aria-label="Vybrat den" value="${ctx.day}" max="${localDate()}"></label>${iconBtn('right', 'Další den', `data-n="1" ${ctx.day >= localDate() ? 'disabled' : ''}`)}`
    $('day-in').onchange = e => { const v = e.target.value; e.target.blur(); if (v) setDay(v) }
    $('day-in').onclick = e => { try { e.target.showPicker() } catch { /* prohlížeč otevře sám */ } }
  }
  bar.onclick = e => { const b = e.target.closest('[data-n]'); if (b) setDay(addDays(ctx.day, +b.dataset.n)) }
  showStatus()
  const root = $('view')
  if (store.loadError) { root.innerHTML = `<section class="w"><h1>Data se nepodařilo načíst</h1><p>${errorText(store.loadError)}</p></section>`; return }
  if (!store.ready) { root.innerHTML = `<section class="w"><h1>Načítám tvoje záznamy</h1><p class="muted">${store.slow ? 'Trvá to déle než obvykle. Zkontroluj připojení, načítání pokračuje.' : 'Chvilku strpení.'}</p></section>`; return }
  const act = document.activeElement, keep = act && root.contains(act) && act.id ? [act.id, act.selectionStart] : null
  VIEWS[ctx.view][2].render(root, ctx)
  if (keep) { const el = $(keep[0]); el?.focus({preventScroll: true}); try { el?.setSelectionRange(keep[1], keep[1]) } catch { /* výběr nemá kurzor */ } }
}
store.subscribe(ctx.render)
// Aplikace otevřená přes půlnoc se přepne na nový den, pokud ukazovala dnešek.
document.addEventListener('visibilitychange', () => { const t = localDate(); if (document.visibilityState === 'visible' && t !== opening) { if (ctx.day === opening) ctx.day = t; opening = t; ctx.render() } })

async function start() {
  route()
  try { await Promise.all([store.start(), food.loadFoods().catch(e => console.error(e))]) } catch (e) { console.error(e); return }
  sync.subscribe(showStatus); sync.start(); ctx.render()
  food.loadProducts().then(ctx.render).catch(e => console.error(e))
  navigator.storage?.persist?.().catch(() => {})
  training.offerDraft(ctx)
}
await start()

if ('serviceWorker' in navigator && (!local || query.has('sw'))) {
  const had = !!navigator.serviceWorker.controller; let turned = false
  const fonts = () => { for (const r of performance.getEntriesByType('resource')) if (/^https:\/\/fonts\./.test(r.name)) fetch(r.name).catch(() => {}) }
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return fonts(); if (!turned) { turned = true; location.reload() } })
  navigator.serviceWorker.register('sw.js').then(reg => {
    const offer = w => { ctx.update = () => w.postMessage('obnovit'); toast('Je připravená nová verze.', {label: 'Obnovit', action: ctx.update, ms: 30000}) }
    if (reg.waiting && had) offer(reg.waiting)
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && had) offer(w) }) })
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}) })
  }).catch(e => console.error(e))
}
