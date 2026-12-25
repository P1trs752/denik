// Čisté výpočty bez přístupu k datům a obrazovce.
const pad = n => String(n).padStart(2, '0')
const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12) }
const r1 = n => Math.round(n * 10) / 10
export const KEYS = ['kcal', 'p', 'c', 'f']

export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDate = toDate
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return localDate(d) }
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5)
export const weekStart = s => addDays(s, -((toDate(s).getDay() + 6) % 7))

export function parseNum(text) {
  const t = String(text ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.')
  return /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Number(t) : null
}
export const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const nutr = (food, grams) => Object.fromEntries(KEYS.map(k => [k, r1((food[k] || 0) * grams / 100)]))
export const sumNutr = items => Object.fromEntries(KEYS.map(k => [k, r1(items.reduce((s, x) => s + (x?.[k] || 0), 0))]))

const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0

export function movingAvg(weights, days = 7) {
  const w = [...weights].sort(byDate)
  return w.map((x, i) => {
    const from = addDays(x.date, 1 - days)
    const win = w.slice(0, i + 1).filter(y => y.date >= from)
    return {date: x.date, avg: Math.round(win.reduce((s, y) => s + y.kg, 0) / win.length * 100) / 100}
  })
}

export const doneSets = sets => (sets || []).filter(s => s.reps > 0)
export const topSet = sets => doneSets(sets).reduce((b, s) =>
  !b || (s.kg || 0) > (b.kg || 0) || ((s.kg || 0) === (b.kg || 0) && s.reps > b.reps) ? s : b, null)

export const exerciseSeries = (workouts, exId) => [...workouts].sort(byDate).flatMap(w => {
  const t = topSet((w.exercises || []).filter(e => e.exId === exId).flatMap(e => e.sets || []))
  return t ? [{date: w.date, kg: t.kg, reps: t.reps}] : []
})

export function lastPerformance(workouts, exId, date, skipId) {
  for (const w of [...workouts].sort(byDate).reverse()) {
    if (w.id === skipId || w.date > date) continue
    const sets = doneSets((w.exercises || []).filter(e => e.exId === exId).flatMap(e => e.sets || []))
    if (sets.length) return {date: w.date, sets}
  }
  return null
}

export const dayEntries = day => Object.entries(day?.entries || {}).filter(([, e]) => e).map(([id, e]) => ({...e, id}))

export function weeklyKcal(days) {
  const weeks = new Map()
  for (const d of days) {
    const list = dayEntries(d)
    if (!list.length) continue
    const w = weekStart(d.date), a = weeks.get(w) || {sum: 0, n: 0}
    a.sum += sumNutr(list).kcal; a.n++; weeks.set(w, a)
  }
  return [...weeks].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([week, a]) => ({week, avg: Math.round(a.sum / a.n), days: a.n}))
}

export function weightFor(weights, date) {
  const w = weights.filter(x => x.date <= date).sort(byDate).at(-1)
  return w ? {date: w.date, kg: w.kg} : null
}

export function searchFoods(foods, query, limit) {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (!words.length) return foods.slice(0, limit)
  const rank = n => (n.startsWith(words[0]) ? 2 : 0) + (words.every(w => (' ' + n).includes(' ' + w)) ? 1 : 0)
  return foods.map((f, i) => ({f, i, n: f.n ?? norm(f.name)}))
    .filter(x => words.every(w => x.n.includes(w))).map(x => ({...x, r: rank(x.n)}))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .slice(0, limit).map(x => x.f)
}
