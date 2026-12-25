import {addDays, nutr, sumNutr, searchFoods, KEYS, norm} from './calc.js'
import {MEALS, nameOf, esc, fmt, dayName, icon, iconBtn, field, readNum, readDate, openDialog, run, bind, Invalid, plural} from './ui.js'
import {errorText, newId} from './store.js'

let base = [], products = []
const getJson = async f => { const r = await fetch(f); if (!r.ok) throw Error(f + ' ' + r.status); return r.json() }
export const loadFoods = async () => { base = await getJson('foods.json') }
/** České výrobky z Open Food Facts. Je jich hodně, proto se načítají až po startu. */
export const loadProducts = async () => { products = (await getJson('products.json')).map(([name, kcal, p, c, f], i) => ({id: 'off-' + i, name, kcal, p, c, f, n: norm(name), src: 'Open Food Facts'})) }
const allFoods = s => [...[...s.state.foods].sort((a, b) => a.name.localeCompare(b.name, 'cs')).map(f => ({...f, own: true})), ...base, ...products]
const macro = x => `B ${fmt(x.p, 1)} · S ${fmt(x.c, 1)} · T ${fmt(x.f, 1)} g`
const pick = (x, keys) => Object.fromEntries(keys.map(k => [k, x[k]]))

export function openFoodForm(ctx, food, name = '', done) {
  const own = food?.own ? food : null
  openDialog({
    title: own ? 'Upravit potravinu' : 'Nová potravina',
    html: field('Název', 'name', own?.name ?? name, {attrs: 'maxlength="80"'}) + '<p class="muted">Hodnoty na 100 g najdeš na obalu.</p><div class="g2">'
      + field('Kalorie', 'kcal', own?.kcal ?? '', {num: true, suffix: 'kcal'}) + field('Bílkoviny', 'p', own?.p ?? '', {num: true, suffix: 'g'}) + field('Sacharidy', 'c', own?.c ?? '', {num: true, suffix: 'g'}) + field('Tuky', 'f', own?.f ?? '', {num: true, suffix: 'g'})
      + '</div>' + field('Váha jednoho kusu', 'piece', own?.piece ?? '', {num: true, suffix: 'g', hint: 'Nepovinné, hodí se třeba pro rohlík.'}),
    async onSubmit(form) {
      const n = form.elements.name.value.trim(); if (!n) throw new Invalid('Napiš název potraviny.', 'name')
      const g = (k, l) => readNum(form, k, l, {max: 100})
      const data = {name: n, kcal: readNum(form, 'kcal', 'Kalorie', {max: 900}), p: g('p', 'Bílkoviny'), c: g('c', 'Sacharidy'), f: g('f', 'Tuky'), piece: readNum(form, 'piece', 'Váha kusu', {min: .1, max: 5000, optional: true})}
      if (data.p + data.c + data.f > 101) throw new Invalid('Bílkoviny, sacharidy a tuky dají dohromady víc než 100 g.', 'p')
      const id = own?.id || newId(); await ctx.store.save('foods', id, data); if (done) setTimeout(() => done({...data, id, own: true}))
    },
  })
}

function amountStep(api, food, start, onDone, label) {
  const per = food, unit = food.piece ? `<div class="seg" role="group" aria-label="Jednotka"><button type="button" data-u="g" aria-pressed="true">Gramy</button><button type="button" data-u="ks" aria-pressed="false">Kusy (${fmt(food.piece, 1)} g)</button></div>` : ''
  let u = 'g'
  api.title(food.name)
  api.body.innerHTML = unit + field('Množství', 'amount', start, {num: true, suffix: 'g'}) + '<p class="calc" aria-live="polite"></p>' + (food.src ? `<p class="muted">Hodnoty: ${esc(food.src)}. U baleného jídla platí obal.</p>` : '')
  const inp = api.form.elements.amount, out = api.body.querySelector('.calc'), foot = api.el.querySelector('footer')
  const grams = () => readNum(api.form, 'amount', 'Množství', {min: .1, max: u === 'ks' ? 100 : 10000}) * (u === 'ks' ? food.piece : 1)
  const show = () => { try { const n = nutr(per, grams()); out.innerHTML = `<b>${fmt(n.kcal)} kcal</b> ${macro(n)}` } catch { out.textContent = 'Napiš množství.' } }
  api.form.addEventListener('input', show)
  api.body.querySelector('.seg')?.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.dataset.u === u) return
    const v = Number(inp.value.replace(',', '.')) || 0; u = b.dataset.u
    inp.value = u === 'ks' ? '1' : fmt(v * food.piece, 1).replace(/\s/g, ''); api.body.querySelector('.in em').textContent = u
    api.body.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b)); show(); inp.select()
  })
  foot.innerHTML = `<button class="btn pri">${label}</button>`; show(); inp.focus(); inp.select()
  api.submit = () => { const g = Math.round(grams() * 10) / 10; return onDone(g, nutr(per, g)) }
}

export function openPicker(ctx, meal, date) {
  const {store} = ctx
  openDialog({
    title: `Přidat: ${nameOf(MEALS, meal)}`, submit: '',
    html: '<label class="fld"><span>Hledat potravinu nebo uložené jídlo</span><span class="in"><input type="search" name="q" autocomplete="off"></span></label><div class="list"></div>',
    onMount(api) {
      const q = api.form.elements.q, list = api.body.querySelector('.list')
      const recent = [], seen = new Set(), days = [...store.state.days].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 30)
      for (const d of days) for (const e of store.entries(d.id)) if (e.grams && !seen.has(norm(e.name))) { seen.add(norm(e.name)); recent.push(e) }
      const foods = allFoods(store), byName = new Map(foods.toReversed().map(f => [f.n ?? norm(f.name), f]))
      let hits = []
      const draw = () => {
        const t = q.value.trim(), rec = searchFoods(store.state.recipes, t, 10)
        hits = t ? searchFoods(foods, t, 40) : recent.map(e => byName.get(norm(e.name))).filter(Boolean).slice(0, 15)
        const title = t ? '' : hits.length ? '<h3>Naposledy</h3>' : ''
        if (!t && !hits.length) hits = foods.slice(0, 30)
        list.innerHTML = (rec.length ? `<h3>Uložená jídla</h3><ul class="rows">${rec.map(r => `<li><button type="button" class="grow" data-a="recipe" data-id="${esc(r.id)}"><b>${esc(r.name)}</b><span>${esc(r.items.map(i => i.name).join(', '))}</span></button><em>${fmt(sumNutr(r.items).kcal)} kcal</em></li>`).join('')}</ul>` : '')
          + title + `<ul class="rows">${hits.map((f, i) => `<li><button type="button" class="grow" data-a="food" data-i="${i}"><b>${esc(f.name)}</b><span>${macro(f)} na 100 g</span></button><em>${fmt(f.kcal)} kcal</em></li>`).join('')}</ul>`
          + (t && !hits.length && !rec.length ? '<p class="empty">Nic takového v tabulkách není.</p>' : '')
          + `<button type="button" class="btn" data-a="new">${icon('plus')}${t ? `Přidat vlastní „${esc(t)}“` : 'Přidat vlastní potravinu'}</button>`
      }
      const choose = f => amountStep(api, f, fmt(recent.find(e => norm(e.name) === norm(f.name))?.grams || f.piece || 100, 1).replace(/\s/g, ''),
        (g, n) => store.addEntries(date, [{meal, name: f.name, grams: g, ...n}]), 'Přidat do jídelníčku')
      q.oninput = draw; draw(); q.focus()
      bind(list, {
        food: d => choose(hits[d.i]), new: () => openFoodForm(ctx, null, q.value.trim(), choose),
        recipe: async (d, b) => { b.disabled = true; const r = store.state.recipes.find(x => x.id === d.id); try { await store.addEntries(date, r.items.map(i => ({meal, ...pick(i, ['name', 'grams', ...KEYS])}))); api.finish() } catch (e) { b.disabled = false; api.error(errorText(e)) } },
      })
    },
    async onSubmit(form, api) { if (!api.submit) { api.body.querySelector('[data-a=food],[data-a=recipe]')?.click(); return false } await api.submit() },
  })
}

function editEntry(ctx, date, e) {
  const per = {name: e.name, ...Object.fromEntries(KEYS.map(k => [k, e[k] / e.grams * 100]))}
  const f = allFoods(ctx.store).find(x => norm(x.name) === norm(e.name)); if (f?.piece) per.piece = f.piece
  openDialog({
    title: e.name, html: '', submit: 'Uložit',
    onMount: api => amountStep(api, per, String(e.grams).replace('.', ','), (g, n) => ctx.store.updateEntry(date, e.id, {...e, grams: g, ...(g === e.grams ? pick(e, KEYS) : n)}), 'Uložit'),
    onSubmit: (form, api) => api.submit(),
  })
}

function copyMeal(ctx, meal, date) {
  const {store} = ctx, clean = d => store.entries(d).filter(e => e.meal === meal).map(({id, at, ...e}) => e)
  const last = [...store.state.days].map(d => d.date).filter(d => d < date && clean(d).length).sort().at(-1) || addDays(date, -1)
  openDialog({
    title: `${nameOf(MEALS, meal)} z jiného dne`, submit: 'Zkopírovat', html: field('Ze dne', 'date', last, {type: 'date'}) + '<div class="list"></div>',
    onMount(api) { const draw = () => { const e = clean(api.form.elements.date.value); api.body.querySelector('.list').innerHTML = e.length ? `<ul class="rows">${e.map(x => `<li><div class="grow"><b>${esc(x.name)}</b><span>${fmt(x.grams, 1)} g</span></div><em>${fmt(x.kcal)} kcal</em></li>`).join('')}</ul>` : '<p class="empty">Ten den tu nic zapsaného není.</p>' }; api.form.elements.date.oninput = draw; draw() },
    async onSubmit(form) { const e = clean(readDate(form)); if (!e.length) throw new Invalid('Vyber den, kde je něco zapsané.', 'date'); await store.addEntries(date, e) },
  })
}

function saveRecipe(ctx, items) {
  openDialog({
    title: 'Uložit jako jídlo', html: `<p class="muted">${esc(items.map(i => `${i.name} ${fmt(i.grams, 1)} g`).join(', '))}</p>` + field('Název', 'name', '', {attrs: 'maxlength="80"'}),
    async onSubmit(form) { const name = form.elements.name.value.trim(); if (!name) throw new Invalid('Napiš název jídla.', 'name'); await ctx.store.save('recipes', newId(), {name, items: items.map(i => pick(i, ['name', 'grams', ...KEYS]))}) },
  })
}

let tab = 'diary', query = '', limit = 40
export function render(root, ctx) {
  const {store, day} = ctx
  const seg = `<div class="seg" role="group" aria-label="Část"><button data-a="tab" data-t="diary" aria-pressed="${tab === 'diary'}">Jídelníček</button><button data-a="tab" data-t="tables" aria-pressed="${tab === 'tables'}">Kalorické tabulky</button></div>`
  const acts = {tab: d => { tab = d.t; ctx.render() }}
  if (tab === 'diary') {
    const all = store.entries(day), sum = sumNutr(all)
    root.innerHTML = `<section class="w"><h1>Jídlo</h1>${seg}<p class="lead"><b>${fmt(sum.kcal)} kcal</b> ${macro(sum)}</p><div class="meals">
    ${MEALS.map(m => { const e = all.filter(x => x.meal === m.id).sort((a, b) => (a.at || 0) - (b.at || 0)); return `<article><div class="head"><h2><i class="sw ${m.id}"></i>${m.name}</h2><em>${e.length ? fmt(sumNutr(e).kcal) + ' kcal' : ''}</em></div>
      <ul class="rows">${e.map(x => `<li><button class="grow" data-a="edit" data-id="${esc(x.id)}"><b>${esc(x.name)}</b><span>${fmt(x.grams, 1)} g · ${macro(x)}</span></button><em>${fmt(x.kcal)} kcal</em>${iconBtn('trash', `Smazat ${x.name}`, `data-a="del" data-id="${esc(x.id)}"`)}</li>`).join('')}</ul>
      <div class="acts"><button class="btn" data-a="add" data-m="${m.id}">${icon('plus')}Přidat</button><button class="btn txt" data-a="copy" data-m="${m.id}">Z jiného dne</button>${e.length > 1 ? `<button class="btn txt" data-a="recipe" data-m="${m.id}">Uložit jako jídlo</button>` : ''}</div></article>` }).join('')}</div></section>`
    const get = id => all.find(e => e.id === id)
    return bind(root, {...acts, add: d => openPicker(ctx, d.m, day), copy: d => copyMeal(ctx, d.m, day), recipe: d => saveRecipe(ctx, all.filter(e => e.meal === d.m)), edit: d => editEntry(ctx, day, get(d.id)),
      del: d => { const {id, ...e} = get(d.id); run(() => store.removeEntry(day, id), `${e.name}: smazáno.`, () => store.updateEntry(day, id, e)) }})
  }
  root.innerHTML = `<section class="w"><h1>Jídlo</h1>${seg}<div class="find"><label class="fld"><span>Hledat v tabulkách</span><span class="in"><input type="search" id="table-q" value="${esc(query)}" autocomplete="off"></span></label><button class="btn acc" data-a="new">${icon('plus')}Vlastní potravina</button></div><div id="table"></div>
  <p class="muted">B jsou bílkoviny, S sacharidy, T tuky, vše v gramech. Hodnoty platí na 100 g. Základní potraviny jsou z USDA FoodData Central, sacharidy v nich zahrnují i vlákninu. České výrobky obsahují data z <a href="https://openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> pod licencí <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>. Píšou je dobrovolníci, tak je občas porovnej s obalem.</p></section>`
  const box = root.querySelector('#table'), foods = allFoods(store)
  const draw = () => {
    const hit = searchFoods(foods, query, 1000), rec = searchFoods(store.state.recipes, query, 100)
    box.innerHTML = (rec.length ? `<h2>Uložená jídla</h2><ul class="rows">${rec.map(r => `<li><div class="grow"><b>${esc(r.name)}</b><span>${esc(r.items.map(i => i.name).join(', '))}</span></div><em>${fmt(sumNutr(r.items).kcal)} kcal</em>${iconBtn('trash', `Smazat ${r.name}`, `data-a="delRec" data-id="${esc(r.id)}"`)}</li>`).join('')}</ul>` : '')
      + `<h2>${plural(hit.length, 'potravina', 'potraviny', 'potravin')}</h2>` + (hit.length ? `<table><thead><tr><th>Na 100 g</th><th>kcal</th><th>B</th><th>S</th><th>T</th></tr></thead><tbody>${hit.slice(0, limit).map(f => `<tr><th scope="row">${f.own ? `<button class="link" data-a="editFood" data-id="${esc(f.id)}">${esc(f.name)}</button>${iconBtn('trash', `Smazat ${f.name}`, `data-a="delFood" data-id="${esc(f.id)}"`)}` : esc(f.name)}</th><td>${fmt(f.kcal)}</td><td>${fmt(f.p, 1)}</td><td>${fmt(f.c, 1)}</td><td>${fmt(f.f, 1)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nic takového tu není. Přidej si vlastní potravinu.</p>')
      + (hit.length > limit ? `<button class="btn" data-a="more">Zobrazit další (${fmt(hit.length - limit)})</button>` : '')
  }
  root.querySelector('#table-q').oninput = e => { query = e.target.value; limit = 40; draw() }
  draw()
  const drop = (list, word) => d => { const {id, ...x} = store.state[list].find(y => y.id === d.id); run(() => store.remove(list, id), `${x.name}: ${word}.`, () => store.save(list, id, x)) }
  bind(root, {...acts, new: () => openFoodForm(ctx, null, query.trim()), more: () => { limit += 100; draw() }, editFood: d => openFoodForm(ctx, foods.find(f => f.own && f.id === d.id)), delFood: drop('foods', 'smazáno'), delRec: drop('recipes', 'smazáno')})
}
