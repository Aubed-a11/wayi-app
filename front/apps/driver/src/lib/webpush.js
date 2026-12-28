// Notifications du navigateur : le telephone ou l'ordinateur sonne meme quand la page est fermee
const API_BASE = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL}/api` : '/api';

export const webPushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const notifPermission = () => (webPushSupported() ? Notification.permission : 'unsupported');

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

// ask = true seulement apres un clic (les navigateurs l'exigent)
export async function enableWebPush(token, { ask = false } = {}) {
  if (!webPushSupported() || !token) return { ok: false, reason: 'unsupported' };
  let perm = Notification.permission;
  if (perm === 'default' && ask) perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: perm };
  const reg = await navigator.serviceWorker.register('/wayi-sw.js');
  await navigator.serviceWorker.ready;
  const r = await fetch(`${API_BASE}/devices/webpush/key`);
  if (!r.ok) return { ok: false, reason: 'server' };
  const { key } = await r.json();
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey) {
    const cur = new Uint8Array(sub.options.applicationServerKey);
    const want = b64ToBytes(key);
    if (cur.length !== want.length || cur.some((v, i) => v !== want[i])) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  const s = await fetch(`${API_BASE}/devices/webpush`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
  return { ok: s.ok, reason: s.ok ? 'granted' : 'server' };
}

export async function testWebPush(token) {
  try {
    const r = await fetch(`${API_BASE}/devices/webpush/test`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    return r.ok ? (await r.json()).ok : false;
  } catch { return false; }
}

// Notifications deja activees sur un autre appareil de ce compte ?
export async function pushStatus(token) {
  try {
    const r = await fetch(`${API_BASE}/devices/webpush/status`, { headers: { Authorization: `Bearer ${token}` } });
    return r.ok ? await r.json() : { wanted: false, devices: 0 };
  } catch { return { wanted: false, devices: 0 }; }
}
