// Sonnerie forte de l'espace restaurant : sonne tant qu'une commande attend d'etre acceptee.
// Les navigateurs bloquent le son tant que la personne n'a pas touche la page une fois :
// le son est donc "deverrouille" au premier toucher ou clic.
let ctx = null;
let timer = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

if (typeof window !== 'undefined') {
  const unlock = () => { audio(); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

// Trois bips aigus et forts, comme une sonnerie de commande
function ringOnce() {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + 0.02;
  [0, 0.28, 0.56].forEach((dt, i) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(i === 2 ? 1320 : 990, t0 + dt);
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(0.9, t0 + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.22);
    o.connect(g).connect(a.destination);
    o.start(t0 + dt);
    o.stop(t0 + dt + 0.24);
  });
  try { navigator.vibrate?.([300, 120, 300, 120, 500]); } catch { /* pas de vibration */ }
}

export function startRinging() {
  if (timer) return;
  ringOnce();
  timer = setInterval(ringOnce, 3000);
}

export function stopRinging() {
  if (timer) { clearInterval(timer); timer = null; }
}

export function soundUnlocked() {
  return !!ctx && ctx.state === 'running';
}
