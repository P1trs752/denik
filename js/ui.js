// Společné prvky: formátování, dialog, hlášky, ikony.
import {parseDate, localDate, addDays, parseNum} from './calc.js'
import {errorText} from './store.js'

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
export const fmt = (n, d = 0) => Number(n).toLocaleString('cs-CZ', {maximumFractionDigits: d})
export const signed = (n, d = 1) => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n), d)
export const dm = s => { const d = parseDate(s); return `${d.getDate()}. ${d.getMonth() + 1}.` + (s.slice(0, 4) === localDate().slice(0, 4) ? '' : ' ' + s.slice(0, 4)) }
export const longDate = s => parseDate(s).toLocaleDateString('cs-CZ', {weekday: 'long', day: 'numeric', month: 'long'})
export const dayName = s => { const t = localDate(); return s === t ? 'Dnes' : s === addDays(t, -1) ? 'Včera' : s === addDays(t, 1) ? 'Zítra' : dm(s) }
export const plural = (n, a, b, c) => `${fmt(n)} ${n === 1 ? a : n > 1 && n < 5 ? b : c}`
export const MEALS = [{id: 'snidane', name: 'Snídaně'}, {id: 'obed', name: 'Oběd'}, {id: 'vecere', name: 'Večeře'}, {id: 'svaciny', name: 'Svačiny'}]
export const POSES = [{id: 'zepredu', name: 'Zepředu'}, {id: 'zboku', name: 'Z boku'}, {id: 'zezadu', name: 'Zezadu'}]
export const nameOf = (list, id) => list.find(x => x.id === id)?.name || ''

const I = {
  today: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  training: '<path d="M2 12h20M6 7v10M18 7v10M9 5v14M15 5v14"/>',
  food: '<path d="M6 3v7a2 2 0 0 0 4 0V3M8 12v9M17 3c-2 1-3 4-3 7 0 2 1 3 3 3zM17 13v8"/>',
  progress: '<path d="M4 4v16h16M7 15l4-5 3 3 5-7"/>',
  photos: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
  edit: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  repeat: '<path d="M5 11a7 7 0 0 1 12-4l2 2M19 5v4h-4M19 13a7 7 0 0 1-12 4l-2-2M5 19v-4h4"/>',
}
export const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`
export const iconBtn = (n, label, attrs) => `<button type="button" class="ib" aria-label="${esc(label)}" title="${esc(label)}" ${attrs}>${icon(n)}</button>`

export const field = (label, name, value = '', {type = 'text', suffix = '', hint = '', num = false, attrs = ''} = {}) =>
  `<label class="fld"><span>${label}</span><span class="in"><input name="${name}" id="f-${name}" type="${type}" value="${esc(num && value !== '' && value != null ? String(value).replace('.', ',') : value)}" ${num ? 'inputmode="decimal" autocomplete="off"' : ''} ${attrs}>${suffix ? `<em>${suffix}</em>` : ''}</span>${hint ? `<small>${hint}</small>` : ''}</label>`

export class Invalid extends Error { constructor(msg, name) { super(msg); this.field = name } }
export function readNum(form, name, label, {min = 0, max = Infinity, optional = false} = {}) {
  const raw = form.elements[name].value, v = parseNum(raw)
  if (v === null && optional && !raw.trim()) return null
  if (v === null) throw new Invalid(`${label}: napiš číslo, třeba 82,5.`, name)
  if (v < min || v > max) throw new Invalid(`${label}: zadej hodnotu od ${fmt(min, 1)} do ${fmt(max, 1)}.`, name)
  return v
}
export function readDate(form, name = 'date') { const v = form.elements[name].value; if (!/^\d{4}-\d\d-\d\d$/.test(v)) throw new Invalid('Vyber datum.', name); return v }

export const opened = []

export function openDialog({title, html, submit = 'Uložit', extra = '', wide = false, onMount, onSubmit, beforeClose}) {
  const d = document.createElement('dialog'); d.className = 'dlg' + (wide ? ' wide' : '')
  d.innerHTML = `<form novalidate><header><h2>${esc(title)}</h2>${iconBtn('x', 'Zavřít', 'data-x')}</header><div class="body">${html}</div><p class="err" role="alert" hidden></p><footer>${extra}${submit ? `<button class="btn pri">${submit}</button>` : ''}</footer></form>`
  document.body.append(d)
  const form = d.firstChild, err = d.querySelector('.err'), rec = {form}
  const api = {
    el: d, form, body: d.querySelector('.body'),
    title: t => { d.querySelector('h2').textContent = t },
    error: (m, name) => { err.textContent = m || ''; err.hidden = !m; const f = name && form.elements[name]; if (f) { f.setAttribute('aria-invalid', 'true'); f.focus() } },
    finish: () => { opened.splice(opened.indexOf(rec), 1); d.close(); d.remove() },
    close: async () => { try { if (await beforeClose?.(api) === false) return } catch (e) { api.error(errorText(e)); return } api.finish() },
  }
  form.addEventListener('input', e => { e.target.removeAttribute('aria-invalid'); if (!err.hidden) api.error('') })
  form.onsubmit = async e => {
    e.preventDefault(); const b = form.querySelector('.pri'); if (b?.disabled) return; if (b) b.disabled = true
    try { if (await onSubmit?.(form, api) !== false) api.finish() } catch (x) { x instanceof Invalid ? api.error(x.message, x.field) : (console.error(x), api.error(errorText(x))) } finally { if (b) b.disabled = false }
  }
  d.querySelector('[data-x]').onclick = api.close
  d.oncancel = e => { e.preventDefault(); api.close() }
  d.onclick = e => { if (e.target === d && !beforeClose && !form.querySelector('input:not([type=search]),textarea')) api.close() }
  opened.push(rec); d.showModal(); onMount?.(api); return api
}

let toastTimer
export function toast(text, {label, action, ms = 6000} = {}) {
  const t = document.getElementById('toast'); clearTimeout(toastTimer); t.replaceChildren(Object.assign(document.createElement('span'), {textContent: text}))
  if (label) t.append(Object.assign(document.createElement('button'), {textContent: label, onclick: () => { t.hidden = true; action() }}))
  t.hidden = false; toastTimer = setTimeout(() => { t.hidden = true }, ms)
}
/** Spustí zápis mimo dialog a chybu nabídne zopakovat. */
export async function run(job, done, undo) {
  try { await job(); if (done) toast(done, undo && {label: 'Vrátit', action: () => run(undo, 'Vráceno')}) }
  catch (e) { console.error(e); toast(errorText(e), {label: 'Zkusit znovu', action: () => run(job, done, undo), ms: 15000}) }
}
/** Tlačítka s data-a="jméno" zavolají actions[jméno](dataset). */
export const bind = (root, actions) => { root.onclick = e => { const b = e.target.closest('[data-a]'); if (b && root.contains(b)) actions[b.dataset.a]?.(b.dataset, b) } }
