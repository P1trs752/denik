// SVG grafy jako text a vrstva s hodnotami pod prstem nebo myší.
import {parseDate} from './calc.js'
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const num = (n, d = 1) => n.toLocaleString('cs-CZ', {maximumFractionDigits: d})
const dm = s => { const d = parseDate(s); return `${d.getDate()}. ${d.getMonth() + 1}.` }
const empty = t => `<p class="empty">${t}</p>`
const f1 = n => n.toFixed(1)

export function ticks(min, max, n = 4) {
  if (min === max) { min -= 1; max += 1 }
  const raw = (max - min) / (n - 1), p = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw * .8)
  const out = []
  for (let v = Math.floor(min / step) * step; ; v += step) { out.push(Math.round(v * 1000) / 1000); if (v >= max) break }
  return out
}
const grid = (ts, y, L, W, R) => ts.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${f1(y(t))}" y2="${f1(y(t))}"/><text class="ax" x="${L - 8}" y="${f1(y(t) + 4)}" text-anchor="end">${num(t, 2)}</text>`).join('')
const svg = (W, H, label, tips, inner) => `<svg class="chart" tabindex="0" role="img" aria-label="${esc(label)}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-tips="${esc(JSON.stringify(tips))}">${inner}<line class="cross" y1="8" y2="${H - 26}" hidden/></svg>`

/** points: [{date,value,note?}], avg: [{date,avg}] nebo nic */
export function lineChart({points, avg, unit, width, height = 230, label = 'Graf'}) {
  if (!points.length) return empty('Zatím žádný zápis')
  const W = Math.max(width, 240), H = height, L = 46, R = 52, T = 14, B = 28
  const xs = points.map(p => +parseDate(p.date)), x0 = Math.min(...xs), x1 = Math.max(...xs)
  const all = [...points.map(p => p.value), ...(avg || []).map(a => a.avg)]
  const ts = ticks(Math.min(...all), Math.max(...all))
  const x = d => x0 === x1 ? (L + W - R) / 2 : L + (+parseDate(d) - x0) / (x1 - x0) * (W - L - R)
  const y = v => T + (ts.at(-1) - v) / (ts.at(-1) - ts[0]) * (H - T - B)
  const line = (avg || points.map(p => ({date: p.date, avg: p.value}))).map(a => [x(a.date), y(a.avg), a.avg])
  const end = line.at(-1)
  const path = line.length > 1 ? `<path class="line" d="M${line.map(p => `${f1(p[0])} ${f1(p[1])}`).join('L')}"/>` : ''
  const dots = points.map(p => `<circle class="${avg ? 'raw' : 'dot'}" cx="${f1(x(p.date))}" cy="${f1(y(p.value))}" r="${avg ? 3 : 4}"/>`).join('')
  const n = x0 === x1 ? 1 : Math.min(4, Math.max(2, Math.floor((W - L - R) / 90)))
  const xt = Array.from({length: n}, (_, i) => { const t = new Date(n === 1 ? x0 : x0 + (x1 - x0) * i / (n - 1)); return [n === 1 ? x(points[0].date) : L + (W - L - R) * i / (n - 1), `${t.getDate()}. ${t.getMonth() + 1}.`] })
  const tips = points.map((p, i) => ({x: x(p.date), v: `${num(p.value)} ${unit}`, t: dm(p.date) + (p.note ? ' · ' + p.note : ''), a: avg?.[i] ? `průměr ${num(avg[i].avg)} ${unit}` : ''}))
  return svg(W, H, `${label}, ${points.length} zápisů, poslední ${num(points.at(-1).value)} ${unit}`, tips,
    grid(ts, y, L, W, R) + xt.map(([a, t]) => `<text class="ax" x="${f1(a)}" y="${H - 6}" text-anchor="middle">${t}</text>`).join('')
    + path + dots + `<circle class="end" cx="${f1(end[0])}" cy="${f1(end[1])}" r="5"/><text class="val" x="${f1(end[0] + 10)}" y="${f1(end[1] + 5)}">${num(end[2])}</text>`)
}

/** bars: [{label,value,note?}] */
export function barChart({bars, goal, width, height = 190, unit = 'kcal', label = 'Graf'}) {
  if (!bars.length) return empty('Zatím žádný zápis')
  const W = Math.max(width, 240), H = height, L = 52, R = 12, T = 22, B = 28
  const ts = ticks(0, Math.max(goal || 0, ...bars.map(b => b.value), 1)), slot = (W - L - R) / bars.length
  const y = v => T + (1 - v / ts.at(-1)) * (H - T - B), bw = Math.min(24, Math.max(2, slot - 2)), every = Math.ceil(46 / slot)
  const cols = bars.map((b, i) => {
    const cx = L + slot * (i + .5), h = H - B - y(b.value), r = Math.min(4, h, bw / 2), l = cx - bw / 2
    const lab = (bars.length - 1 - i) % every === 0 ? `<text class="ax" x="${f1(cx)}" y="${H - 6}" text-anchor="middle">${esc(b.label)}</text>` : ''
    return (h > 0 ? `<path class="col" d="M${f1(l)} ${H - B}v${f1(r - h)}q0 ${f1(-r)} ${f1(r)} ${f1(-r)}h${f1(bw - 2 * r)}q${f1(r)} 0 ${f1(r)} ${f1(r)}v${f1(h - r)}z"/>` : '') + lab
  }).join('')
  const g = goal ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${f1(y(goal))}" y2="${f1(y(goal))}"/><text class="ax strong" x="${W - R}" y="${f1(y(goal) - 6)}" text-anchor="end">cíl ${num(goal, 0)}</text>` : ''
  return svg(W, H, `${label}, poslední ${num(bars.at(-1).value, 0)} ${unit}`, bars.map((b, i) => ({x: L + slot * (i + .5), v: `${num(b.value, 0)} ${unit}`, t: b.label + (b.note ? ' · ' + b.note : ''), a: ''})), grid(ts, y, L, W, R) + cols + g)
}

/** Nakreslí graf do prvku podle jeho šířky a přidá odečet hodnot. */
export function mountChart(el, make) {
  let w = 0
  const draw = () => {
    if (!el.clientWidth || el.clientWidth === w) return
    w = el.clientWidth; el.innerHTML = make(w)
    const s = el.querySelector('svg'); if (!s) return
    const tips = JSON.parse(s.dataset.tips), cross = s.querySelector('.cross'), box = document.createElement('div')
    box.className = 'tip'; box.hidden = true; el.append(box); let cur = tips.length - 1
    const show = i => {
      cur = i; const t = tips[i]; box.replaceChildren(...[['b', t.v], ['span', t.a], ['span', t.t]].filter(r => r[1]).map(([n, x]) => Object.assign(document.createElement(n), {textContent: x})))
      cross.removeAttribute('hidden'); cross.setAttribute('x1', t.x); cross.setAttribute('x2', t.x); box.hidden = false
      box.style.left = Math.max(0, Math.min(w - box.offsetWidth, t.x - box.offsetWidth / 2)) + 'px'
    }
    const hide = () => { cross.setAttribute('hidden', ''); box.hidden = true }
    s.onpointermove = s.onpointerdown = e => { const x = e.clientX - s.getBoundingClientRect().left; show(tips.reduce((b, t, i) => Math.abs(t.x - x) < Math.abs(tips[b].x - x) ? i : b, 0)) }
    s.onpointerleave = hide; s.onblur = hide; s.onfocus = () => { if (s.matches(':focus-visible')) show(cur) }
    s.onkeydown = e => { const d = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (d) { e.preventDefault(); show(Math.max(0, Math.min(tips.length - 1, cur + d))) } }
  }
  const ro = new ResizeObserver(draw); ro.observe(el); draw()
}
