import {localDate, parseNum, doneSets, topSet, searchFoods} from './calc.js'
import {allPlans, isReady, startPlan, planFrom, sameExercises, lastFor, lastDone} from './plans.js'
import {esc, fmt, dm, longDate, icon, iconBtn, field, openDialog, run, bind, plural, toast, Invalid} from './ui.js'
import {errorText, newId} from './store.js'

const E = (id, name, bw) => ({id, name, bodyweight: !!bw})
export const BASE = [
  E('bench', 'Bench press'), E('bench-sikma', 'Bench press na šikmé lavici'), E('tlak-jednorucky', 'Tlak s jednoručkami na lavici'), E('rozpazky', 'Rozpažky'), E('peck-deck', 'Peck deck'), E('kliky', 'Kliky', 1), E('dipy', 'Kliky na bradlech', 1),
  E('drep', 'Dřep'), E('predni-drep', 'Přední dřep'), E('leg-press', 'Leg press'), E('vypady', 'Výpady'), E('bulharsky-drep', 'Bulharský dřep'), E('predkopavani', 'Předkopávání'), E('zakopavani', 'Zakopávání'), E('hip-thrust', 'Hip thrust'), E('vypony', 'Výpony na lýtka'),
  E('mrtvy-tah', 'Mrtvý tah'), E('rumunsky-tah', 'Rumunský mrtvý tah'), E('shyby', 'Shyby', 1), E('stahovani', 'Stahování horní kladky'), E('pritahy-osa', 'Přítahy osy v předklonu'), E('pritahy-jednorucka', 'Přítahy jednoručky'), E('pritahy-kladka', 'Přítahy spodní kladky'), E('face-pull', 'Face pull'),
  E('tlak-nad-hlavu', 'Tlak nad hlavu'), E('tlak-ramena-jednorucky', 'Tlak na ramena s jednoručkami'), E('upazovani', 'Upažování'), E('predpazovani', 'Předpažování'), E('kricky', 'Krčení ramen'),
  E('biceps-osa', 'Biceps s osou'), E('biceps-jednorucky', 'Biceps s jednoručkami'), E('kladivove', 'Kladivové zdvihy'), E('triceps-kladka', 'Triceps na kladce'), E('francouzsky-tlak', 'Francouzský tlak'),
  E('plank', 'Plank', 1), E('sklapovacky', 'Sklapovačky', 1), E('zkracovacky', 'Zkracovačky', 1), E('zvedani-nohou', 'Zvedání nohou ve visu', 1),
]
export const allExercises = s => [...s.state.exercises, ...BASE]
const setText = x => x.kg ? `${x.reps} × ${fmt(x.kg, 2)} kg` : `${x.reps}×`
const DRAFT = 'fitness-denik-rozepsany-trenink'
const draft = {
  get() { try { return JSON.parse(localStorage.getItem(DRAFT)) } catch { return null } },
  set(w) { try { w ? localStorage.setItem(DRAFT, JSON.stringify(w)) : localStorage.removeItem(DRAFT) } catch { /* bez místní kopie */ } },
}
export function offerDraft(ctx) {
  const w = draft.get()
  if (w?.id) toast('Poslední trénink se nestihl uložit.', {label: 'Otevřít', action: () => openWorkout(ctx, w, w.date, {unsaved: true}), ms: 20000})
}

function pickExercise(ctx, done) {
  const {store} = ctx
  openDialog({
    title: 'Vyber cvik', submit: '', html: `<label class="fld"><span>Hledat nebo pojmenovat vlastní</span><span class="in"><input type="search" name="q" autocomplete="off"></span></label><div class="list"></div>`,
    onMount(api) {
      const q = api.form.elements.q, list = api.body.querySelector('.list')
      const used = new Map(); store.state.workouts.forEach(w => (w.exercises || []).forEach(e => used.set(e.exId, (used.get(e.exId) || 0) + 1)))
      const all = allExercises(store).sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0))
      const draw = () => {
        const t = q.value.trim(), hit = searchFoods(all, t, 60), same = all.some(e => e.name.toLowerCase() === t.toLowerCase())
        list.innerHTML = `<ul class="rows">${hit.map(e => `<li><button type="button" class="grow" data-a="pick" data-id="${esc(e.id)}"><b>${esc(e.name)}</b></button></li>`).join('')}</ul>` + (t && !same ? `<button type="button" class="btn" data-a="own">${icon('plus')}Přidat vlastní cvik „${esc(t)}“</button>` : '')
      }
      q.oninput = draw; draw(); q.focus()
      const own = async () => { const name = q.value.trim(), id = newId(); try { await store.save('exercises', id, {name, bodyweight: false}); api.finish(); done({id, name}) } catch (e) { api.error(errorText(e)) } }
      bind(list, {pick: d => { api.finish(); done(all.find(e => e.id === d.id)) }, own})
      api.form.addEventListener('submit', () => { const b = list.querySelector('[data-a]'); b?.click() })
    },
    onSubmit: () => false,
  })
}

/** plan: tréninkový den, ze kterého se předvyplní cviky nového tréninku. */
export function openWorkout(ctx, workout, date, {unsaved = false, plan} = {}) {
  const {store} = ctx
  const w = workout ? structuredClone({...workout, exercises: workout.exercises || []}) : {id: newId(), date, exercises: [], ...(plan && startPlan(plan))}
  let timer, inflight = null, dirty = unsaved && !!w.exercises.length, bad = new Set()
  const status = t => { const el = api.el.querySelector('.st'); if (el) el.textContent = t }
  const flush = async () => {
    clearTimeout(timer); if (!dirty) return inflight
    dirty = false; status('Ukládám…')
    const job = inflight = store.save('workouts', w.id, (({id, ...data}) => structuredClone(data))(w))
    try { await job; if (!dirty) { draft.set(null); status('Uloženo') } }
    catch (e) { dirty = true; status('Neuloženo'); throw e } finally { if (inflight === job) inflight = null }
  }
  const change = () => { dirty = true; draft.set(w); status('Ukládám…'); clearTimeout(timer); timer = setTimeout(() => flush().catch(e => api.error(errorText(e))), 700) }
  const hide = () => { if (document.visibilityState === 'hidden') flush().catch(() => {}) }
  const day = () => w.planId && allPlans(store.state.plans).find(p => p.id === w.planId)
  const draw = focus => {
    api.body.querySelector('.ex').innerHTML = w.exercises.map((x, i) => {
      const last = lastFor(store.state.workouts, w.planId, x.exId, w.date, w.id)
      return `<section class="exo"><div class="head"><h3>${esc(x.name)}</h3>${iconBtn('trash', `Odebrat ${x.name}`, `data-a="delEx" data-i="${i}"`)}</div>
      ${last ? `<p class="muted">Minule ${dm(last.date)}: ${last.sets.map(setText).join(', ')}</p>` : '<p class="muted">Zatím bez minulého výkonu.</p>'}
      ${x.sets.map((s, j) => { const h = last?.sets[j] || last?.sets.at(-1); const c = (k, v, l, hint) => `<span class="in"><input id="s-${i}-${j}-${k}" data-i="${i}" data-j="${j}" data-k="${k}" inputmode="${k === 'kg' ? 'decimal' : 'numeric'}" autocomplete="off" aria-label="${esc(x.name)}, série ${j + 1}, ${l}" value="${v == null ? '' : String(v).replace('.', ',')}" placeholder="${hint == null ? '' : String(hint).replace('.', ',')}"><em>${k === 'kg' ? 'kg' : 'opak.'}</em></span>`
        return `<div class="set"><b>${j + 1}.</b>${c('reps', s.reps, 'opakování', h?.reps)}${c('kg', s.kg, 'kila', h?.kg)}${iconBtn('x', `Smazat sérii ${j + 1}`, `data-a="delSet" data-i="${i}" data-j="${j}"`)}</div>` }).join('')}
      <button type="button" class="btn" data-a="addSet" data-i="${i}">${icon(x.sets.at(-1)?.reps ? 'repeat' : 'plus')}${x.sets.at(-1)?.reps ? 'Zopakovat sérii' : 'Přidat sérii'}</button></section>`
    }).join('')
    const p = day(), b = api.body.querySelector('[data-a=toPlan]'); b.hidden = !p || !w.exercises.length || sameExercises(p.exercises, w.exercises); if (p) b.textContent = `Uložit cviky i do dne ${p.name}`
    if (focus) document.getElementById(focus)?.focus()
  }
  const api = openDialog({
    title: w.plan || (workout ? 'Trénink' : 'Nový trénink'), submit: 'Hotovo', wide: true,
    extra: '<span class="st muted" role="status"></span>',
    html: field('Datum', 'date', w.date, {type: 'date', attrs: `max="${localDate()}"`}) + `<div class="ex"></div><button type="button" class="btn" data-a="addEx">${icon('plus')}Přidat cvik</button><button type="button" class="btn txt" data-a="toPlan" hidden></button><p class="muted">U cviků s vlastní vahou nech kila prázdná.</p>`,
    async beforeClose() { if (bad.size) { api.error('Oprav červeně označená čísla.'); return false } await flush(); document.removeEventListener('visibilitychange', hide) },
    async onSubmit() {
      if (bad.size) throw new Invalid('Oprav červeně označená čísla.')
      await flush(); document.removeEventListener('visibilitychange', hide)
    },
  })
  document.addEventListener('visibilitychange', hide)
  api.form.addEventListener('input', e => {
    const t = e.target, d = t.dataset
    if (t.name === 'date') { if (t.value) { w.date = t.value; if (w.exercises.length) change() } return }
    if (!d.k) return
    const v = parseNum(t.value), wrong = t.value.trim() !== '' && (v === null || (d.k === 'reps' && (!Number.isInteger(v) || v < 1)) || v > 2000)
    bad[wrong ? 'add' : 'delete'](t.id); if (wrong) t.setAttribute('aria-invalid', 'true')
    w.exercises[d.i].sets[d.j][d.k] = wrong ? null : v; change()
  })
  api.form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.k) { e.preventDefault(); const all = [...api.body.querySelectorAll('[data-k]')]; (all[all.indexOf(e.target) + 1] || e.target).focus() } })
  const structural = f => (...a) => { bad.clear(); const focus = f(...a); draw(focus); change() }
  bind(api.body, {
    addEx: () => pickExercise(ctx, structural(e => { w.exercises.push({exId: e.id, name: e.name, sets: [{reps: null, kg: null}]}); return `s-${w.exercises.length - 1}-0-reps` })),
    delEx: structural(d => { w.exercises.splice(+d.i, 1) }),
    addSet: structural(d => { const s = w.exercises[d.i].sets; s.push(s.length ? {...s.at(-1)} : {reps: null, kg: null}); return `s-${d.i}-${s.length - 1}-reps` }),
    delSet: structural(d => { w.exercises[d.i].sets.splice(+d.j, 1) }),
    async toPlan(_, b) {
      const {id, ...p} = day(); b.disabled = true
      try { await store.save('plans', id, {...p, exercises: planFrom(w.exercises)}); b.hidden = true; status(`Cviky uložené do dne ${p.name}`) } catch (e) { api.error(errorText(e)) } finally { b.disabled = false }
    },
  })
  draw(); if (unsaved && w.exercises.length) change()
}

const MAX_SETS = 12
/** Nastavení tréninkového dne: název, cviky, jejich pořadí a počet sérií. */
export function openPlan(ctx, plan) {
  const {store} = ctx, {id, ...old} = structuredClone(plan || {id: newId(), name: '', order: Date.now(), exercises: []}), ex = old.exercises
  let touched = false, warned = false
  const draw = () => {
    api.body.querySelector('.ex').innerHTML = ex.map((x, i) => `<section class="exo"><div class="head"><h3>${esc(x.name)}</h3>${iconBtn('trash', `Odebrat ${x.name}`, `data-a="del" data-i="${i}"`)}</div>
      <div class="step">${iconBtn('minus', `${x.name}: ubrat sérii`, `data-a="less" data-i="${i}" ${x.sets <= 1 ? 'disabled' : ''}`)}<b class="cnt" aria-live="polite">${plural(x.sets, 'série', 'série', 'sérií')}</b>${iconBtn('plus', `${x.name}: přidat sérii`, `data-a="more" data-i="${i}" ${x.sets >= MAX_SETS ? 'disabled' : ''}`)}${i ? iconBtn('up', `Posunout ${x.name} výš`, `data-a="up" data-i="${i}"`) : ''}</div></section>`).join('')
      || '<p class="muted">Přidej cviky, které v tenhle den cvičíš. Příště je najdeš připravené.</p>'
  }
  const api = openDialog({
    title: plan ? plan.name : 'Nový tréninkový den', wide: true, extra: plan ? '<button type="button" class="btn txt danger" data-a="delPlan">Smazat den</button>' : '',
    html: field('Název', 'name', old.name, {attrs: 'maxlength="40" autocomplete="off"'}) + `<div class="ex"></div><button type="button" class="btn" data-a="addEx">${icon('plus')}Přidat cvik</button>`,
    beforeClose() { if (touched && !warned) { warned = true; api.error('Změny nejsou uložené. Dalším klepnutím na křížek je zahodíš.'); return false } },
    async onSubmit(form) {
      const name = form.elements.name.value.trim(); if (!name) throw new Invalid('Napiš název dne.', 'name')
      await store.save('plans', id, {...old, name, exercises: ex}); toast(`${name}: uloženo.`)
    },
  })
  const edit = f => d => { f(+d.i); touched = true; warned = false; api.error(''); draw() }
  api.form.addEventListener('input', () => { touched = true; warned = false })
  bind(api.form, {
    addEx: () => pickExercise(ctx, e => edit(() => ex.push({exId: e.id, name: e.name, sets: 3}))({})),
    del: edit(i => ex.splice(i, 1)), less: edit(i => ex[i].sets--), more: edit(i => ex[i].sets++), up: edit(i => ex.splice(i - 1, 0, ...ex.splice(i, 1))),
    delPlan() { const {id: _, ...was} = plan; api.finish(); run(() => isReady(id) ? store.save('plans', id, {...was, hidden: true}) : store.remove('plans', id), `${plan.name}: den smazaný. Zapsané tréninky zůstaly.`, () => store.save('plans', id, was)) },
  })
  draw()
}

let shown = 20
export function render(root, ctx) {
  const {store, day} = ctx, all = [...store.state.workouts].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1)
  const plans = allPlans(store.state.plans), plan = d => plans.find(p => p.id === d.id)
  root.innerHTML = `<section class="w"><div class="head"><h1>Trénink</h1><button class="btn" data-a="new">${icon('plus')}Volný trénink</button></div>
  ${day === localDate() ? '' : `<p class="muted">Zapisuješ na ${esc(longDate(day))}.</p>`}
  <ul class="rows plans">${plans.map(p => { const last = lastDone(all, p.id), open = all.some(w => w.planId === p.id && w.date === day), n = p.exercises.length
    return `<li><div class="grow"><b>${esc(p.name)}</b><span>${n ? plural(n, 'cvik', 'cviky', 'cviků') : 'Zatím bez cviků'}${last ? `, naposledy ${dm(last)}` : ''}</span></div>${n || open ? `<button class="btn" data-a="start" data-id="${esc(p.id)}">${open ? 'Pokračovat' : 'Začít'}</button>${iconBtn('edit', `Upravit den ${p.name}`, `data-a="editPlan" data-id="${esc(p.id)}"`)}` : `<button class="btn" data-a="editPlan" data-id="${esc(p.id)}">Nastavit cviky</button>`}</li>` }).join('')}</ul>
  <button class="btn txt" data-a="newPlan">${icon('plus')}Nový tréninkový den</button>
  ${all.length ? all.slice(0, shown).map(w => `<article class="wo"><div class="head"><h2>${w.plan ? `${esc(w.plan)}, ` : ''}${esc(longDate(w.date))}</h2><span>${iconBtn('edit', 'Upravit trénink', `data-a="edit" data-id="${esc(w.id)}"`)}${iconBtn('trash', 'Smazat trénink', `data-a="del" data-id="${esc(w.id)}"`)}</span></div>
    <ul class="rows">${(w.exercises || []).map(e => { const t = topSet(e.sets), n = doneSets(e.sets); return `<li><div class="grow"><b>${esc(e.name)}</b><span>${n.map(setText).join(', ') || 'Bez zapsaných sérií'}</span></div><em>${t?.kg ? fmt(t.kg, 2) + ' kg' : ''}</em></li>` }).join('')}</ul></article>`).join('')
    + (all.length > shown ? `<button class="btn" data-a="more">Zobrazit starší (${fmt(all.length - shown)})</button>` : '')
    : '<p class="empty">Zatím žádný trénink. U každého cviku pak uvidíš, co jsi zvedal minule.</p>'}</section>`
  bind(root, {
    start: d => openWorkout(ctx, all.find(w => w.planId === d.id && w.date === day), day, {plan: plan(d)}), editPlan: d => openPlan(ctx, plan(d)), newPlan: () => openPlan(ctx),
    new: () => openWorkout(ctx, null, day), edit: d => openWorkout(ctx, all.find(w => w.id === d.id)), more: () => { shown += 20; ctx.render() },
    del: d => { const {id, ...w} = all.find(x => x.id === d.id); run(() => store.remove('workouts', id), 'Trénink smazaný.', () => store.save('workouts', id, w)) },
  })
}
