// Propojení zařízení, instalace a záloha.
import {esc, icon, field, openDialog, toast, plural, Invalid} from './ui.js'
import {errorText} from './store.js'
import {localDate} from './calc.js'
import {makeBackup, restoreBackup} from './backup.js'

const changes = n => plural(n, 'změna čeká', 'změny čekají', 'změn čeká')
/** Krátký stav do záhlaví. Nikdy netvrdí „odesláno“, dokud něco čeká. */
export function syncLabel(sync) {
  const n = sync.pending()
  if (['none', 'out'].includes(sync.status)) return ''
  if (sync.status === 'login') return 'Přihlas se znovu'
  if (sync.status === 'offline') return n ? `Bez připojení, ${changes(n)}` : 'Bez připojení'
  if (sync.status === 'error' || sync.photoError) return 'Odeslání se nedaří'
  return n || sync.status === 'syncing' ? 'Odesílám…' : 'Odesláno'
}
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
let prompt = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e })

function link(sync) {
  const n = sync.pending()
  if (sync.status === 'none') return '<p>Propojení zatím není zapnuté. Zápisy zůstávají jen v tomhle zařízení.</p>'
  if (['out', 'login'].includes(sync.status)) return `<p>${sync.status === 'login' ? 'Přihlášení vypršelo. Data v zařízení zůstala, po přihlášení se odešlou.' : 'Přihlas se na telefonu i počítači stejně a uvidíš na obou stejná data.'}</p>`
    + field('E-mail', 'email', sync.email, {type: 'email', attrs: 'autocomplete="username"'}) + field('Heslo', 'password', '', {type: 'password', attrs: 'autocomplete="current-password"'}) + '<button class="btn pri">Přihlásit</button>'
  const text = sync.status === 'offline' ? (n ? `Bez připojení. V zařízení ${changes(n)} na odeslání.` : 'Bez připojení. Odesláno je všechno.')
    : sync.status === 'error' ? `Propojení se nedaří. ${errorText(sync.error)}` : sync.photoError ? `Fotky se nedaří odeslat. ${errorText(sync.photoError)}` : n || sync.status === 'syncing' ? 'Odesílám…' : 'Všechno je odeslané.'
  return `<p><b>${esc(sync.email)}</b><br><span role="status">${text}</span></p><div class="acts"><button type="button" class="btn" data-a="sync">${icon('repeat')}Propojit teď</button><button type="button" class="btn txt danger" data-a="out">Odhlásit</button></div>`
}
function install() {
  if (standalone()) return ''
  const how = prompt ? `<button type="button" class="btn acc" data-a="install">${icon('plus')}Nainstalovat</button>`
    : ios() ? '<p>Otevři stránku v Safari, klepni na Sdílet a vyber „Přidat na plochu“. Přihlas se až v aplikaci z plochy.</p>'
    : '<p>V Chromu nebo Edgi otevři nabídku prohlížeče a vyber „Nainstalovat“ nebo „Přidat na plochu“.</p>'
  return `<section><h3>Nainstalovat jako aplikaci</h3>${how}</section>`
}
export function openAccount(ctx) {
  const {sync, backend} = ctx; let leaving = false
  openDialog({
    title: 'Aplikace', submit: '',
    html: `<section><h3>Propojení zařízení</h3><div class="link-box"></div></section>${install()}
    <section><h3>Záloha</h3><p class="muted">Jeden soubor se všemi zápisy i fotkami. Obnova doplní, co chybí, a nic nepřepíše.</p><div class="acts"><button type="button" class="btn" data-a="save">Stáhnout zálohu</button><label class="btn file">Obnovit ze zálohy<input type="file" name="backup" accept=".json,application/json"></label></div></section>
    ${ctx.update ? '<section><h3>Nová verze</h3><button type="button" class="btn" data-a="update">Obnovit aplikaci</button></section>' : ''}`,
    onMount(api) {
      const box = api.body.querySelector('.link-box'); let shown = ''
      const draw = () => {
        if (!api.el.isConnected) return stop()
        const h = link(sync); if (h === shown) return
        const form = ['out', 'login'].includes(sync.status); if (form && box.querySelector('[name=password]')) return
        shown = h; box.innerHTML = h
      }
      const stop = sync.subscribe(draw); draw()
      const acts = {
        sync: () => sync.run(),
        async out(b) {
          const n = sync.pending()
          if (!leaving) { leaving = true; b.textContent = n ? `Opravdu? ${plural(n, 'neodeslaná změna', 'neodeslané změny', 'neodeslaných změn')} se ztratí` : 'Opravdu odhlásit? Data smažu jen odsud'; return }
          await sync.signOut(); leaving = false; toast('Odhlášeno.')
        },
        async install() { const p = prompt; prompt = null; p.prompt(); await p.userChoice; api.finish() },
        update: () => ctx.update(),
        async save(b) {
          b.disabled = true
          try {
            const r = await makeBackup(backend), name = `fitness-denik-${localDate()}.json`, file = new File([r.blob], name, {type: 'application/json'})
            if (ios() && navigator.canShare?.({files: [file]})) await navigator.share({files: [file]}).catch(e => { if (e.name !== 'AbortError') throw e })
            else { const a = Object.assign(document.createElement('a'), {href: URL.createObjectURL(r.blob), download: name}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) }
            toast(r.missing ? `Záloha je hotová, ale ${plural(r.missing, 'fotka chybí', 'fotky chybí', 'fotek chybí')}. Zkus to s připojením.` : 'Záloha je hotová.')
          } finally { b.disabled = false }
        },
      }
      api.body.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; try { await acts[b.dataset.a]?.(b) } catch (x) { console.error(x); api.error(errorText(x)) } })
      api.form.elements.backup.onchange = async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return
        try { const r = await restoreBackup(backend, f); toast(r.added ? `Obnoveno: ${plural(r.added, 'záznam', 'záznamy', 'záznamů')}.` : 'Všechno ze zálohy už tu je.') } catch (x) { console.error(x); api.error(errorText(x)) }
      }
    },
    async onSubmit(form) {
      const f = form.elements; if (!f.password) return false
      if (!f.email.value.trim()) throw new Invalid('Napiš e-mail.', 'email')
      if (!f.password.value) throw new Invalid('Napiš heslo.', 'password')
      await sync.signIn(f.email.value.trim(), f.password.value); toast('Přihlášeno.')
    },
  })
}
