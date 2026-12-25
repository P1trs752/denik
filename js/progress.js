import {localDate, addDays, movingAvg, weeklyKcal, exerciseSeries} from './calc.js'
import {esc, fmt, signed, dm, icon, iconBtn, bind, run} from './ui.js'
import {lineChart, barChart, mountChart} from './charts.js'
import {openWeight} from './today.js'

const RANGES = [[30, 'Měsíc'], [90, '3 měsíce'], [365, 'Rok'], [0, 'Vše']]
let range = 90, exId = null, shown = 7
export function render(root, ctx) {
  const {store} = ctx, s = store.state, from = range ? addDays(localDate(), -range) : ''
  const all = [...s.weights].sort((a, b) => a.date < b.date ? -1 : 1), ws = all.filter(w => w.date >= from), avg = movingAvg(all).filter(a => a.date >= from)
  const weeks = weeklyKcal(s.days).filter(w => addDays(w.week, 6) >= from)
  const names = new Map(); [...s.workouts].sort((a, b) => a.date < b.date ? 1 : -1).forEach(w => (w.exercises || []).forEach(e => { if (!names.has(e.exId)) names.set(e.exId, e.name) }))
  if (!names.has(exId)) exId = names.keys().next().value ?? null
  const series = exId ? exerciseSeries(s.workouts, exId).filter(x => x.date >= from) : [], bw = series.every(x => !x.kg)
  const diff = ws.length > 1 ? avg.at(-1).avg - avg[0].avg : null, rows = [...ws].reverse()
  root.innerHTML = `<section class="w"><h1>${diff === null ? 'Progres' : `${signed(diff)} kg od ${dm(ws[0].date)}`}</h1>
  <div class="seg" role="group" aria-label="Období">${RANGES.map(([d, n]) => `<button data-a="range" data-d="${d}" aria-pressed="${d === range}">${n}</button>`).join('')}</div>
  <div class="charts"><article><h2>Tělesná váha</h2><p class="key"><span><i class="k-line"></i>průměr za 7 dní</span><span><i class="k-dot"></i>jednotlivá vážení, kg</span></p><div class="plot" id="c-w"></div></article>
  <article><h2>Průměrné denní kalorie po týdnech</h2><p class="key">Počítají se jen dny, kdy máš zapsané jídlo.</p><div class="plot" id="c-k"></div></article>
  <article><h2>Zvedané váhy</h2>${names.size ? `<label class="fld"><span>Cvik</span><span class="in"><select id="ex-sel">${[...names].map(([id, n]) => `<option value="${esc(id)}" ${id === exId ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></span></label><p class="key">${bw ? 'Nejvíc opakování v sérii' : 'Nejtěžší série v tréninku, kg'}</p>` : ''}<div class="plot" id="c-e"></div></article>
  <article><div class="head"><h2>Zápisy váhy</h2><button class="btn" data-a="add">${icon('plus')}Zapsat</button></div>${rows.length ? `<ul class="rows">${rows.slice(0, shown).map(w => `<li><button class="grow" data-a="edit" data-d="${esc(w.date)}"><b>${fmt(w.kg, 1)} kg</b><span>${dm(w.date)}</span></button>${iconBtn('trash', `Smazat váhu ${dm(w.date)}`, `data-a="del" data-id="${esc(w.id)}"`)}</li>`).join('')}</ul>${rows.length > shown ? `<button class="btn txt" data-a="more">Zobrazit další (${rows.length - shown})</button>` : ''}` : '<p class="empty">V tomhle období žádné vážení.</p>'}</article></div></section>`
  mountChart(root.querySelector('#c-w'), width => lineChart({points: ws.map(w => ({date: w.date, value: w.kg})), avg, unit: 'kg', width, label: 'Tělesná váha'}))
  mountChart(root.querySelector('#c-k'), width => barChart({bars: weeks.slice(-52).map(w => ({label: dm(w.week), value: w.avg, note: `${w.days} dní se zápisem`})), goal: s.settings.kcalGoal, width, label: 'Průměrné denní kalorie po týdnech'}))
  mountChart(root.querySelector('#c-e'), width => lineChart({points: series.map(x => ({date: x.date, value: bw ? x.reps : x.kg || 0, note: bw ? '' : `${x.reps} opak.`})), unit: bw ? 'opak.' : 'kg', width, label: names.get(exId) || 'Cvik'}))
  const sel = root.querySelector('#ex-sel'); if (sel) sel.onchange = () => { exId = sel.value; ctx.render() }
  bind(root, {
    range: d => { range = +d.d; shown = 7; ctx.render() }, add: () => openWeight(ctx, localDate()), edit: d => openWeight(ctx, d.d), more: () => { shown += 60; ctx.render() },
    del: d => { const {id, ...w} = s.weights.find(x => x.id === d.id); run(() => store.remove('weights', id), 'Zápis smazaný.', () => store.save('weights', id, w)) },
  })
}
