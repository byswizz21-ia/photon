// Page servie au téléphone (un seul fichier, rien à installer) : fichiers de l'étagère à
// télécharger, envoi de fichiers vers le PC et, si l'option est cochée, la télécommande.
// Couleurs reprises de src/renderer/tokens.css (thème par défaut de Photon) ; icônes Phosphor.
// Le script ne passe que par textContent : aucun nom de fichier n'est interprété comme du HTML.

const ICONS: Record<string, string> = {
  previous:
    'M199.81,34a16,16,0,0,0-16.24.43L64,109.23V40a8,8,0,0,0-16,0V216a8,8,0,0,0,16,0V146.77l119.57,74.78A15.95,15.95,0,0,0,208,208.12V47.88A15.86,15.86,0,0,0,199.81,34ZM192,208,64.16,128,192,48.07Z',
  toggle:
    'M184,64V192a8,8,0,0,1-16,0V64a8,8,0,0,1,16,0Zm40-8a8,8,0,0,0-8,8V192a8,8,0,0,0,16,0V64A8,8,0,0,0,224,56Zm-80,72a15.76,15.76,0,0,1-7.33,13.34L48.48,197.49A15.91,15.91,0,0,1,24,184.15V71.85A15.91,15.91,0,0,1,48.48,58.51l88.19,56.15A15.76,15.76,0,0,1,144,128Zm-16.18,0L40,72.08V183.93Z',
  next: 'M200,32a8,8,0,0,0-8,8v69.23L72.43,34.45A15.95,15.95,0,0,0,48,47.88V208.12a16,16,0,0,0,24.43,13.43L192,146.77V216a8,8,0,0,0,16,0V40A8,8,0,0,0,200,32ZM64,207.93V48.05l127.84,80Z',
  down: 'M155.51,24.81a8,8,0,0,0-8.42.88L77.25,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H77.25l69.84,54.31A8,8,0,0,0,160,224V32A8,8,0,0,0,155.51,24.81ZM32,96H72v64H32ZM144,207.64,88,164.09V91.91l56-43.55ZM208,128a39.93,39.93,0,0,1-10,26.46,8,8,0,0,1-12-10.58,24,24,0,0,0,0-31.72,8,8,0,1,1,12-10.58A40,40,0,0,1,208,128Z',
  up: 'M155.51,24.81a8,8,0,0,0-8.42.88L77.25,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H77.25l69.84,54.31A8,8,0,0,0,160,224V32A8,8,0,0,0,155.51,24.81ZM32,96H72v64H32ZM144,207.64,88,164.09V91.91l56-43.55Zm54-106.08a40,40,0,0,1,0,52.88,8,8,0,0,1-12-10.58,24,24,0,0,0,0-31.72,8,8,0,0,1,12-10.58ZM248,128a79.9,79.9,0,0,1-20.37,53.34,8,8,0,0,1-11.92-10.67,64,64,0,0,0,0-85.33,8,8,0,1,1,11.92-10.67A79.83,79.83,0,0,1,248,128Z',
  mute: 'M53.92,34.62A8,8,0,1,0,42.08,45.38L73.55,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H77.25l69.84,54.31A8,8,0,0,0,160,224V175.09l42.08,46.29a8,8,0,1,0,11.84-10.76ZM32,96H72v64H32ZM144,207.64,88,164.09V95.89l56,61.6Zm42-63.77a24,24,0,0,0,0-31.72,8,8,0,1,1,12-10.57,40,40,0,0,1,0,52.88,8,8,0,0,1-12-10.59Zm-80.16-76a8,8,0,0,1,1.4-11.23l39.85-31A8,8,0,0,1,160,32v74.83a8,8,0,0,1-16,0V48.36l-26.94,21A8,8,0,0,1,105.84,67.91ZM248,128a79.9,79.9,0,0,1-20.37,53.34,8,8,0,0,1-11.92-10.67,64,64,0,0,0,0-85.33,8,8,0,1,1,11.92-10.67A79.83,79.83,0,0,1,248,128Z',
  mic: 'M213.92,218.62l-160-176A8,8,0,0,0,42.08,53.38L80,95.09V128a48,48,0,0,0,69.11,43.12l11.1,12.2A63.41,63.41,0,0,1,128,192a64.07,64.07,0,0,1-64-64,8,8,0,0,0-16,0,80.11,80.11,0,0,0,72,79.6V240a8,8,0,0,0,16,0V207.59a78.83,78.83,0,0,0,35.16-12.22l30.92,34a8,8,0,1,0,11.84-10.76ZM128,160a32,32,0,0,1-32-32V112.69l41.66,45.82A32,32,0,0,1,128,160Zm57.52-3.91A63.32,63.32,0,0,0,192,128a8,8,0,0,1,16,0,79.16,79.16,0,0,1-8.11,35.12,8,8,0,0,1-7.19,4.49,7.88,7.88,0,0,1-3.51-.82A8,8,0,0,1,185.52,156.09ZM84,44.87A48,48,0,0,1,176,64v64a49.19,49.19,0,0,1-.26,5,8,8,0,0,1-8,7.17,8.13,8.13,0,0,1-.84,0,8,8,0,0,1-7.12-8.79c.11-1.1.17-2.24.17-3.36V64A32,32,0,0,0,98.64,51.25,8,8,0,1,1,84,44.87Z',
  download:
    'M224,144v64a8,8,0,0,1-8,8H40a8,8,0,0,1-8-8V144a8,8,0,0,1,16,0v56H208V144a8,8,0,0,1,16,0Zm-101.66,5.66a8,8,0,0,0,11.32,0l40-40a8,8,0,0,0-11.32-11.32L136,124.69V32a8,8,0,0,0-16,0v92.69L93.66,98.34a8,8,0,0,0-11.32,11.32Z',
  upload:
    'M224,144v64a8,8,0,0,1-8,8H40a8,8,0,0,1-8-8V144a8,8,0,0,1,16,0v56H208V144a8,8,0,0,1,16,0ZM93.66,77.66,120,51.31V144a8,8,0,0,0,16,0V51.31l26.34,26.35a8,8,0,0,0,11.32-11.32l-40-40a8,8,0,0,0-11.32,0l-40,40A8,8,0,0,0,93.66,77.66Z'
}

const icon = (name: string): string =>
  `<svg viewBox="0 0 256 256" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`

const STYLE = `
:root{--bg:#07080b;--text:#f3f4f6;--muted:#a3a8b3;--faint:#8b909b;--accent:#7cc4ff;--on-accent:#07080b;
--line:rgb(255 255 255/.08);--tile:rgb(255 255 255/.06);--press:rgb(255 255 255/.12);--danger:#ff9aa8;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;padding:20px 16px 32px;background:radial-gradient(120% 60% at 50% 0%,#14202e 0%,var(--bg) 60%);
color:var(--text);font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-tap-highlight-color:transparent}
h1{margin:0 0 16px;font-size:22px;font-weight:300;letter-spacing:.02em}
h1 b{font-weight:600;color:var(--accent)}
.tabs{display:flex;gap:6px;margin-bottom:16px}
.tab{flex:1;height:40px;border:1px solid var(--line);border-radius:999px;background:var(--tile);color:var(--muted);font:inherit}
.tab[aria-selected=true]{background:color-mix(in srgb,var(--accent) 18%,transparent);color:var(--accent);border-color:transparent}
section{display:flex;flex-direction:column;gap:12px}
.label{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint)}
ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
li a{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--tile);color:var(--text);text-decoration:none}
li a:active{background:var(--press)}
.name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.size{color:var(--faint);font-size:13px}
svg{width:22px;height:22px;fill:currentColor;flex:none}
.big{display:flex;align-items:center;justify-content:center;gap:10px;min-height:56px;border:0;border-radius:16px;background:var(--accent);color:var(--on-accent);font:inherit;font-weight:600}
.big:active,.pad button:active{transform:scale(.97)}
.msg{min-height:20px;margin:0;color:var(--muted);text-align:center}
.pad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.pad button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:88px;border:1px solid var(--line);
border-radius:20px;background:var(--tile);color:var(--text);font:inherit;font-size:13px;transition:transform .12s}
.pad button svg{width:30px;height:30px}
.pad .main{color:var(--accent)}
.code{margin:8px 0;font-size:56px;font-weight:200;letter-spacing:.2em;text-align:center;color:var(--accent)}
.empty{color:var(--muted);text-align:center;padding:12px}
[hidden]{display:none!important}
progress{width:100%;accent-color:var(--accent)}
`

// Script de la page : chemins relatifs (« api/files ») sous /<jeton>/.
const SCRIPT = `
const $ = (id) => document.getElementById(id)
const icons = ${JSON.stringify(Object.fromEntries(Object.keys(ICONS).map((k) => [k, icon(k)])))}
const size = (n) => n < 1e3 ? n + ' o' : n < 1e6 ? Math.round(n / 1e3) + ' Ko' : n < 1e9 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mo' : (n / 1e9).toFixed(1).replace('.', ',') + ' Go'
const say = (id, text) => { $(id).textContent = text }

async function files() {
  const list = $('files')
  try {
    const res = await fetch('api/files', { cache: 'no-store' })
    if (!res.ok) throw new Error(res.status === 403 ? 'Partage fermé dans Photon.' : 'Erreur ' + res.status)
    const items = await res.json()
    list.replaceChildren(...items.map((f) => {
      const a = document.createElement('a')
      a.href = 'files/' + encodeURIComponent(f.id)
      a.setAttribute('download', f.name)
      a.innerHTML = icons.download
      const name = document.createElement('span'); name.className = 'name'; name.textContent = f.name
      const s = document.createElement('span'); s.className = 'size'; s.textContent = size(f.size)
      a.append(name, s)
      const li = document.createElement('li'); li.append(a); return li
    }))
    $('none').hidden = items.length > 0
  } catch (e) { say('filesMsg', e.message) }
}

function send(file) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', 'upload')
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name))
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) $('bar').value = e.loaded / e.total }
    xhr.onload = () => resolve(xhr.status === 200 ? '' : xhr.responseText || 'Erreur ' + xhr.status)
    xhr.onerror = () => resolve('Connexion perdue')
    xhr.send(file)
  })
}

$('pick').onchange = async (e) => {
  const chosen = [...e.target.files]
  e.target.value = ''
  if (!chosen.length) return
  $('bar').hidden = false
  let sent = 0
  for (const [i, file] of chosen.entries()) {
    say('upMsg', 'Envoi ' + (i + 1) + '/' + chosen.length + ' : ' + file.name)
    $('bar').value = 0
    const error = await send(file)
    if (error) { say('upMsg', file.name + ' : ' + error); $('bar').hidden = true; return }
    sent++
  }
  $('bar').hidden = true
  say('upMsg', sent + (sent > 1 ? ' fichiers envoyés' : ' fichier envoyé') + ' dans Téléchargements › Photon.')
  files()
}

for (const tab of document.querySelectorAll('.tab')) {
  tab.onclick = () => {
    for (const t of document.querySelectorAll('.tab')) t.setAttribute('aria-selected', t === tab)
    $('filesTab').hidden = tab.dataset.tab !== 'files'
    $('remoteTab').hidden = tab.dataset.tab !== 'remote'
    if (tab.dataset.tab === 'remote') remote()
  }
}

// Télécommande : session gardée le temps de l'onglet.
let session = sessionStorage.getItem('photon-session') || ''
const call = (path, body) => fetch(path, {
  method: body ? 'POST' : 'GET',
  headers: { 'X-Photon-Session': session, 'Content-Type': 'application/json' },
  body: body && JSON.stringify(body)
})

async function remote() {
  if (!$('remoteTab')) return
  $('pair').hidden = !!session
  $('pad').hidden = !session
  if (!session) return
  const res = await call('api/remote')
  if (res.status === 401) { session = ''; sessionStorage.removeItem('photon-session'); return remote() }
  const { apps } = await res.json()
  $('apps').replaceChildren(...apps.map((name, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name
    b.onclick = () => act({ action: 'launch', app: i }); return b
  }))
  $('appsLabel').hidden = !apps.length
}

async function act(body) {
  const res = await call('api/remote', body).catch(() => null)
  if (!res) return say('remoteMsg', 'Connexion perdue')
  if (res.status === 401) { session = ''; sessionStorage.removeItem('photon-session'); say('remoteMsg', 'Session expirée : appaire à nouveau.'); return remote() }
  say('remoteMsg', (await res.json()).message || '')
}

if ($('pairBtn')) {
  for (const b of document.querySelectorAll('[data-action]')) b.onclick = () => act({ action: b.dataset.action })
  $('pairBtn').onclick = async () => {
    const res = await fetch('api/pair', { method: 'POST' })
    if (!res.ok) return say('pairMsg', res.status === 429 ? 'Trop de demandes, réessaie dans 2 min.' : 'Appairage fermé dans Photon.')
    const { id, code } = await res.json()
    say('code', code); $('code').hidden = false
    say('pairMsg', 'Tape ce code dans Photon (Étagère).')
    const timer = setInterval(async () => {
      const state = await fetch('api/pair/' + encodeURIComponent(id)).then((r) => r.json()).catch(() => ({ state: 'pending' }))
      if (state.state === 'pending') return
      clearInterval(timer); $('code').hidden = true
      if (state.state === 'paired') { session = state.session; sessionStorage.setItem('photon-session', session); say('pairMsg', ''); remote() }
      else say('pairMsg', 'Code expiré ou refusé. Réessaie.')
    }, 1500)
  }
}

files()
`

export function phonePage(nonce: string, remote: boolean): string {
  const tabs = remote
    ? `<div class="tabs" role="tablist"><button class="tab" role="tab" data-tab="files" aria-selected="true">Fichiers</button><button class="tab" role="tab" data-tab="remote" aria-selected="false">Télécommande</button></div>`
    : ''
  const remoteTab = remote
    ? `<section id="remoteTab" hidden>
<div id="pair"><p class="msg" id="pairMsg">Ce téléphone n'est pas encore autorisé.</p><p class="code" id="code" hidden></p><button class="big" id="pairBtn" type="button">Appairer ce téléphone</button></div>
<div id="pad" hidden><section>
<span class="label">Musique</span>
<div class="pad"><button type="button" data-action="music:previous">${icon('previous')}Précédent</button><button type="button" class="main" data-action="music:toggle">${icon('toggle')}Lecture</button><button type="button" data-action="music:next">${icon('next')}Suivant</button></div>
<span class="label">Son</span>
<div class="pad"><button type="button" data-action="volume:down">${icon('down')}Moins fort</button><button type="button" data-action="volume:mute">${icon('mute')}Muet</button><button type="button" data-action="volume:up">${icon('up')}Plus fort</button></div>
<div class="pad"><button type="button" data-action="mic:mute">${icon('mic')}Micro</button></div>
<span class="label" id="appsLabel" hidden>Apps</span>
<div class="pad" id="apps"></div>
<p class="msg" id="remoteMsg"></p>
</section></div>
</section>`
    : ''
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><title>Photon</title>
<style nonce="${nonce}">${STYLE}</style></head><body>
<h1><b>Photon</b> · téléphone</h1>
${tabs}
<section id="filesTab">
<span class="label">Sur l'étagère du PC</span>
<ul id="files"></ul><p class="empty" id="none" hidden>Étagère vide.</p><p class="msg" id="filesMsg"></p>
<label class="big">${icon('upload')}Envoyer vers le PC<input id="pick" type="file" multiple hidden></label>
<progress id="bar" max="1" value="0" hidden></progress><p class="msg" id="upMsg"></p>
</section>
${remoteTab}
<script nonce="${nonce}">${SCRIPT}</script></body></html>`
}
