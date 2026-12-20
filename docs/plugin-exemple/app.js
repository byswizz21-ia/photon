// Plugin d'exemple de Photon. Pas de réseau, pas d'accès à Windows : seulement des messages.
// Photon → plugin : photon:init { data, theme, size }, photon:data { data } (réglages changés
// ailleurs, ex. même widget épinglé sur le bureau), photon:theme { theme }, photon:size { size }.
// Plugin → Photon : photon:ready (une fois à l'écoute), photon:save { data } (ses réglages, JSON).
let count = 0
const value = document.getElementById('value')

function show() {
  value.textContent = String(count)
}

function applyTheme(theme) {
  const root = document.documentElement.style
  root.setProperty('--accent', theme.accent)
  root.setProperty('--on-accent', theme.onAccent)
  root.setProperty('--text', theme.text)
  root.setProperty('--muted', theme.muted)
  root.setProperty('--radius', `${theme.radius}px`)
  root.setProperty('--font', theme.font)
}

function change(step) {
  count += step
  show()
  window.parent.postMessage({ type: 'photon:save', data: { count } }, '*')
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return // seul Photon parle au plugin
  const message = event.data
  if (message.type === 'photon:init') {
    count = Number(message.data.count) || 0
    applyTheme(message.theme)
    show()
  } else if (message.type === 'photon:data') {
    count = Number(message.data.count) || 0
    show()
  } else if (message.type === 'photon:theme') applyTheme(message.theme)
  else if (message.type === 'photon:size') {
    document.body.classList.toggle('small', message.size.height < 120)
  }
})

document.getElementById('minus').addEventListener('click', () => change(-1))
document.getElementById('plus').addEventListener('click', () => change(1))
window.parent.postMessage({ type: 'photon:ready' }, '*')
