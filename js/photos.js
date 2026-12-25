import {localDate, weightFor, daysBetween} from './calc.js'
import {POSES, nameOf, esc, fmt, signed, dm, longDate, icon, field, readDate, openDialog, bind, Invalid, plural, toast} from './ui.js'

const MAX = 1600
export const fit = (w, h, max = MAX) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] }
/** Zmenší fotku. Nový JPEG nenese údaje o místě pořízení. */
export async function shrink(file) {
  const url = URL.createObjectURL(file), img = new Image()
  try {
    img.src = url
    await img.decode().catch(() => { throw new Invalid('Tuhle fotku prohlížeč neumí otevřít. Zkus JPEG nebo PNG.') })
    const [w, h] = fit(img.naturalWidth, img.naturalHeight), c = Object.assign(document.createElement('canvas'), {width: w, height: h})
    c.getContext('2d').drawImage(img, 0, 0, w, h)
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); if (!blob) throw new Invalid('Fotku se nepodařilo zmenšit.')
    return blob
  } finally { URL.revokeObjectURL(url) }
}
const poseField = v => `<label class="fld"><span>Póza</span><span class="in"><select name="pose">${POSES.map(p => `<option value="${p.id}" ${p.id === v ? 'selected' : ''}>${p.name}</option>`).join('')}</select></span></label>`
const kgOf = (s, p) => { const w = weightFor(s.state.weights, p.date); return w ? `${fmt(w.kg, 1)} kg${w.date === p.date ? '' : ` (${dm(w.date)})`}` : 'bez váhy' }
let pose = 'zepredu', a = null, b = null, shown = 24

export function openUpload(ctx, date) {
  if (!ctx.store.canPhoto) return toast('Fotky zatím ukládat nejde. Úložiště se ještě načítá, nebo tu není dostupné.')
  let url
  openDialog({
    title: 'Přidat fotku',
    html: `<div class="files"><label class="btn">${icon('photos')}Vyfotit<input type="file" name="cam" accept="image/*" capture="environment"></label><label class="btn">${icon('plus')}Vybrat z galerie<input type="file" name="file" accept="image/*"></label></div><img class="prev" alt="Náhled vybrané fotky" hidden>` + field('Datum', 'date', date, {type: 'date', attrs: `max="${localDate()}"`}) + poseField(pose),
    onMount(api) {
      api.form.addEventListener('change', e => {
        if (e.target.type !== 'file' || !e.target.files[0]) return
        api.file = e.target.files[0]; const i = api.body.querySelector('.prev'); URL.revokeObjectURL(url); i.src = url = URL.createObjectURL(api.file); i.hidden = false; i.onerror = () => { i.hidden = true; api.file = null; api.error('Tuhle fotku prohlížeč neumí otevřít. Zkus JPEG nebo PNG.') }
      })
    },
    async onSubmit(form, api) {
      if (!api.file) throw new Invalid('Nejdřív vyber nebo vyfoť fotku.')
      const d = readDate(form), p = form.elements.pose.value
      await ctx.store.addPhoto(await shrink(api.file), {date: d, pose: p}); pose = p; URL.revokeObjectURL(url); toast('Fotka uložená.')
    },
  })
}

function openPhoto(ctx, p) {
  let sure = false
  openDialog({
    title: longDate(p.date), extra: `<button type="button" class="btn txt danger" data-del>Smazat fotku</button>`,
    html: `<img class="full" src="${esc(ctx.store.photoUrl(p))}" alt="${nameOf(POSES, p.pose)}, ${dm(p.date)}"><p class="lead">${kgOf(ctx.store, p)}</p>` + field('Datum', 'date', p.date, {type: 'date', attrs: `max="${localDate()}"`}) + poseField(p.pose),
    onMount(api) {
      const del = api.el.querySelector('[data-del]')
      del.onclick = async () => {
        if (!sure) { sure = true; del.textContent = 'Opravdu smazat? Nejde vrátit'; return }
        del.disabled = true
        try { await ctx.store.removePhoto(p.id); api.finish(); toast('Fotka smazaná.') } catch (e) { del.disabled = false; api.error('Fotku se nepodařilo smazat. Zkus to znovu.') }
      }
    },
    onSubmit: form => ctx.store.save('photos', p.id, {date: readDate(form), pose: form.elements.pose.value, assetId: p.assetId}),
  })
}

export function render(root, ctx) {
  const {store} = ctx, list = store.state.photos.filter(p => p.pose === pose).sort((x, y) => x.date < y.date ? 1 : x.date > y.date ? -1 : x.id < y.id ? 1 : -1)
  const A = list.find(p => p.id === a) || list.at(-1), B = list.find(p => p.id === b) || list[0]
  const sel = (id, cur, label) => `<label class="fld"><span>${label}</span><span class="in"><select id="${id}">${list.map(p => `<option value="${esc(p.id)}" ${p === cur ? 'selected' : ''}>${dm(p.date)}</option>`).join('')}</select></span></label>`
  const fig = (p, id, label) => `<figure>${sel(id, p, label)}<img src="${esc(store.photoUrl(p))}" alt="${nameOf(POSES, p.pose)}, ${dm(p.date)}"><figcaption>${kgOf(store, p)}</figcaption></figure>`
  const wa = A && weightFor(store.state.weights, A.date), wb = B && weightFor(store.state.weights, B.date)
  root.innerHTML = `<section class="w"><div class="head"><h1>Fotky</h1><button class="btn acc" data-a="add">${icon('plus')}Přidat fotku</button></div>
  <div class="seg" role="group" aria-label="Póza">${POSES.map(p => `<button data-a="pose" data-p="${p.id}" aria-pressed="${p.id === pose}">${p.name}</button>`).join('')}</div>
  ${list.length > 1 ? `<h2>${plural(Math.abs(daysBetween(A.date, B.date)), 'den', 'dny', 'dní')} mezi fotkami${wa && wb ? `, ${signed(wb.kg - wa.kg)} kg` : ''}</h2><div class="cmp">${fig(A, 'ph-a', 'Před')}${fig(B, 'ph-b', 'Po')}</div>` : ''}
  ${list.length ? `<h2>Všechny</h2><div class="grid">${list.slice(0, shown).map(p => `<button data-a="open" data-id="${esc(p.id)}"><img loading="lazy" src="${esc(store.photoUrl(p))}" alt="${nameOf(POSES, p.pose)}"><b>${dm(p.date)}</b><span>${kgOf(store, p)}</span></button>`).join('')}</div>${list.length > shown ? `<button class="btn" data-a="more">Zobrazit starší (${list.length - shown})</button>` : ''}` : `<p class="empty">Tady zatím žádná fotka není. Po druhé se ukáže porovnání před a po.</p>`}
  <p class="muted" id="usage"></p></section>`
  const sa = root.querySelector('#ph-a'), sb = root.querySelector('#ph-b')
  if (sa) { sa.onchange = () => { a = sa.value; ctx.render() }; sb.onchange = () => { b = sb.value; ctx.render() } }
  if (store.canPhoto) store.usage().then(u => { const el = root.querySelector('#usage'); if (el) el.textContent = `Fotky zabírají ${fmt(u.bytes / 1e6, 1)} MB${u.maxBytes ? ` z ${fmt(u.maxBytes / 1e6)} MB` : ''}.` }).catch(() => {})
  bind(root, {add: () => openUpload(ctx, ctx.day), pose: d => { pose = d.p; a = b = null; ctx.render() }, open: d => openPhoto(ctx, list.find(p => p.id === d.id)), more: () => { shown += 24; ctx.render() }})
}
