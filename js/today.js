import {localDate, sumNutr, weightFor, addDays, doneSets, topSet} from './calc.js'
import {MEALS, esc, fmt, signed, dm, icon, iconBtn, field, readNum, readDate, openDialog, run, bind, plural} from './ui.js'
import {openPicker} from './food.js'
import {openWorkout} from './training.js'
import {openUpload} from './photos.js'

export function openWeight(ctx, date) {
  const {store} = ctx, old = store.state.weights.find(w => w.date === date)
  openDialog({
    title: old ? 'Upravit váhu' : 'Zapsat váhu',
    html: field('Tělesná váha', 'kg', old?.kg ?? '', {num: true, suffix: 'kg', attrs: 'autofocus'}) + field('Datum', 'date', date, {type: 'date', attrs: `max="${localDate()}"`}),
    async onSubmit(form) {
      const kg = readNum(form, 'kg', 'Váha', {min: 20, max: 400}), to = readDate(form)
      await store.save('weights', to, {date: to, kg})
      if (old && to !== date) await store.remove('weights', date)
    },
  })
}

export function openGoals(ctx) {
  const s = ctx.store.state.settings
  openDialog({
    title: 'Denní cíl',
    html: field('Kalorie', 'kcal', s.kcalGoal ?? '', {num: true, suffix: 'kcal'}) + field('Bílkoviny', 'protein', s.proteinGoal ?? '', {num: true, suffix: 'g'}) + '<p class="muted">Prázdné pole znamená bez cíle.</p>',
    onSubmit: form => ctx.store.saveSettings({
      kcalGoal: readNum(form, 'kcal', 'Kalorie', {min: 500, max: 10000, optional: true}),
      proteinGoal: readNum(form, 'protein', 'Bílkoviny', {min: 1, max: 1000, optional: true}),
    }),
  })
}

export function barbell(entries, goal) {
  const total = sumNutr(entries).kcal, scale = Math.max(goal || 0, total) || 1
  const plates = MEALS.map(m => ({...m, kcal: sumNutr(entries.filter(e => e.meal === m.id)).kcal})).filter(m => m.kcal > 0)
  const text = plates.length ? plates.map(m => `${m.name} ${fmt(m.kcal)} kcal`).join(', ') : 'zatím nic'
  return `<div class="barbell" role="img" aria-label="Kalorie podle jídel: ${text}"><i class="grip"></i><i class="collar"></i><div class="sleeve">
    ${plates.map(m => `<b class="plate ${m.id}" style="width:${(m.kcal / scale * 100).toFixed(2)}%">${m.kcal / scale > .2 ? `<span>${m.name}</span>` : ''}</b>`).join('')}
    ${goal && total > goal ? `<i class="mark" style="left:${(goal / scale * 100).toFixed(2)}%"></i>` : ''}</div></div>`
}

export function render(root, ctx) {
  const {store, day} = ctx, s = store.state, entries = store.entries(day), sum = sumNutr(entries), {kcalGoal, proteinGoal} = s.settings
  const now = s.weights.find(w => w.date === day), last = now || weightFor(s.weights, day)
  const prev = last && weightFor(s.weights, addDays(last.date, -1)), left = kcalGoal ? Math.round(kcalGoal - sum.kcal) : null
  const work = s.workouts.filter(w => w.date === day)
  root.innerHTML = `
  <section class="hero"><div class="in-w">
    <div><p>${now ? 'Tělesná váha' : last ? `Poslední váha, ${dm(last.date)}` : 'Tělesná váha'}</p>
      <strong class="big">${last ? `${fmt(last.kg, 1)}<small> kg</small>` : '–'}</strong>
      <p>${prev ? `${signed(last.kg - prev.kg)} kg od ${dm(prev.date)}` : last ? 'První zápis' : 'Zapiš první váhu a začne ti růst graf.'}</p></div>
    <button class="btn acc" data-a="weight">${icon(now ? 'edit' : 'plus')}${now ? 'Upravit váhu' : 'Zapsat váhu'}</button>
  </div></section>
  <section class="w"><div class="head"><h2>${fmt(sum.kcal)}${kcalGoal ? ` z ${fmt(kcalGoal)}` : ''} kcal</h2><button class="btn txt" data-a="goals">${kcalGoal || proteinGoal ? 'Upravit cíl' : 'Nastavit cíl'}</button></div>
    ${barbell(entries, kcalGoal)}
    <p class="lead">${left === null ? 'Bez denního cíle.' : left >= 0 ? `Zbývá ${fmt(left)} kcal.` : `O ${fmt(-left)} kcal přes cíl.`}</p>
    <dl class="macro"><div><dt>Bílkoviny</dt><dd>${fmt(sum.p)}${proteinGoal ? ` z ${fmt(proteinGoal)}` : ''} g</dd></div><div><dt>Sacharidy</dt><dd>${fmt(sum.c)} g</dd></div><div><dt>Tuky</dt><dd>${fmt(sum.f)} g</dd></div></dl>
    <ul class="rows">${MEALS.map(m => { const e = entries.filter(x => x.meal === m.id); return `<li><i class="sw ${m.id}"></i><button class="grow" data-a="food"><b>${m.name}</b><span>${e.length ? esc(e.map(x => x.name).join(', ')) : 'Nic zapsaného'}</span></button><em>${e.length ? fmt(sumNutr(e).kcal) + ' kcal' : ''}</em>${iconBtn('plus', `Přidat: ${m.name}`, `data-a="add" data-m="${m.id}"`)}</li>` }).join('')}</ul></section>
  <section class="w split"><div><h2>Trénink</h2>${work.length ? `<ul class="rows">${work.map(w => { const n = (w.exercises || []).reduce((a, e) => a + doneSets(e.sets).length, 0); return `<li><button class="grow" data-a="workout" data-id="${esc(w.id)}"><b>${esc(w.plan || (w.exercises || []).map(e => e.name).join(', ') || 'Rozepsaný trénink')}</b><span>${plural(n, 'série', 'série', 'sérií')}${(w.exercises || []).map(e => topSet(e.sets)).filter(t => t?.kg).length ? `, nejvíc ${fmt(Math.max(...w.exercises.map(e => topSet(e.sets)?.kg || 0)), 2)} kg` : ''}</span></button></li>` }).join('')}</ul>` : '<p class="muted">Tenhle den žádný trénink.</p>'}
    <button class="btn" data-a="workout">${icon('plus')}Zapsat trénink</button></div>
    <div><h2>Fotka</h2><p class="muted">${s.photos.some(p => p.date === day) ? 'Pro tenhle den už fotku máš.' : 'Foť ve stejném světle a póze, pak se dobře porovnává.'}</p><button class="btn" data-a="photo">${icon('plus')}Přidat fotku</button></div></section>`
  bind(root, {
    weight: () => openWeight(ctx, now ? now.date : day), goals: () => openGoals(ctx), food: () => ctx.go('food'),
    add: d => openPicker(ctx, d.m, day), photo: () => openUpload(ctx, day),
    workout: d => d.id ? openWorkout(ctx, s.workouts.find(w => w.id === d.id), day) : ctx.go('training'),
  })
}
