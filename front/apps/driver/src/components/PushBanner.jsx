import { useEffect, useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { enableWebPush, notifPermission, testWebPush, webPushSupported } from '../lib/webpush';

// Bandeau "Activer les notifications" : une fois active, l'appareil sonne a chaque
// nouvelle commande ou course, meme ecran verrouille ou page fermee.
export default function PushBanner({ token, what }) {
  const [state, setState] = useState(notifPermission());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (token && notifPermission() === 'granted') enableWebPush(token).then(r => setState(r.ok ? 'on' : notifPermission())).catch(() => {});
  }, [token]);

  if (!webPushSupported()) {
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!ios) return null;
    return (
      <div style={box}>
        <Bell size={18} aria-hidden="true" />
        <span style={{ flex: 1 }}>Sur iPhone : touche Partager puis « Sur l'écran d'accueil », ouvre WAYI depuis l'icône, puis active les notifications.</span>
      </div>
    );
  }
  if (state === 'on') return null;

  const activate = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await enableWebPush(token, { ask: true });
      if (r.ok) { setState('on'); testWebPush(token); }
      else if (r.reason === 'denied') { setState('denied'); setMsg("Notifications bloquées : autorise-les dans les réglages du navigateur pour ce site (icône à gauche de l'adresse)."); }
      else setMsg("Activation impossible pour le moment, réessaie.");
    } catch { setMsg("Activation impossible sur ce navigateur. Essaie avec Chrome."); }
    setBusy(false);
  };

  return (
    <div style={box}>
      <BellRing size={18} aria-hidden="true" />
      <span style={{ flex: 1 }}>
        <b style={{ display: 'block' }}>Active les notifications</b>
        Ton appareil sonnera à chaque {what}, même écran verrouillé.
        {msg && <span style={{ display: 'block', marginTop: 4, color: '#B42318' }}>{msg}</span>}
      </span>
      <button onClick={activate} disabled={busy} style={btn}>{busy ? '...' : 'Activer'}</button>
    </div>
  );
}

const box = { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', margin: '0 0 14px', borderRadius: 14, background: '#FFF4EE', border: '1px solid #F6C9B4', color: '#2B1A12', fontSize: 13, lineHeight: 1.4 };
const btn = { border: 0, borderRadius: 10, padding: '9px 14px', background: '#DC3D1F', color: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer' };
