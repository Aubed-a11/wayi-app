import { useEffect, useState } from 'react';
import { BellRing, BellOff, CheckCircle2 } from 'lucide-react';
import { enableWebPush, notifPermission, testWebPush, webPushSupported } from '../lib/webpush';
import { isNative } from '../lib/native';

// Carte toujours visible dans le profil : etat des notifications de cet appareil
// et bouton « Activer » (ou « Tester » quand c'est deja actif).
export default function NotifCard({ token }) {
  const [state, setState] = useState(notifPermission());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (token && notifPermission() === 'granted') {
      enableWebPush(token).then(r => setState(r.ok ? 'on' : notifPermission())).catch(() => {});
    }
  }, [token]);

  if (isNative || !token) return null;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);

  const activate = async () => {
    if (!webPushSupported()) { setMsg(ios ? "Sur iPhone, Apple n'autorise les notifications que pour WAYI posé sur l'écran d'accueil : touche Partager puis « Sur l'écran d'accueil », ouvre WAYI depuis l'icône et touche Activer." : 'Ce navigateur ne gère pas les notifications. Ouvre www.wayibenin.com dans Chrome puis touche Activer.'); return; }
    setBusy(true); setMsg('');
    try {
      const r = await enableWebPush(token, { ask: true });
      if (r.ok) { setState('on'); testWebPush(token); setMsg('C\'est activé ! Une notification de test arrive.'); }
      else if (r.reason === 'denied') setState('denied');
      else setMsg('Activation impossible pour le moment, réessaie.');
    } catch { setMsg('Activation impossible sur ce navigateur. Essaie avec Chrome.'); }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    const ok = await testWebPush(token);
    setMsg(ok ? 'Notification de test envoyée.' : 'Envoi impossible, réessaie.');
    setBusy(false);
  };

  let Icon = BellRing, title = 'Active les notifications', text = 'Sois prévenu à chaque étape de ta commande et de nos nouveautés, même téléphone verrouillé.', action = null;

  if (state === 'on' || state === 'granted') {
    Icon = CheckCircle2;
    title = 'Notifications activées';
    text = 'Ce téléphone sonne à chaque étape de ta commande.';
    action = <button onClick={test} disabled={busy} style={btnGhost}>{busy ? '...' : 'Tester'}</button>;
  } else if (state === 'denied') {
    Icon = BellOff;
    title = 'Notifications bloquées';
    text = ios
      ? 'Réglages de l\'iPhone > Notifications > WAYI : active « Autoriser les notifications ».'
      : 'Touche l\'icône à gauche de l\'adresse du site > Autorisations > Notifications : Autoriser.';
    action = <button onClick={activate} disabled={busy} style={btn}>{busy ? '...' : 'Activer'}</button>;
  } else {
    action = <button onClick={activate} disabled={busy} style={btn}>{busy ? '...' : 'Activer'}</button>;
  }

  const on = state === 'on' || state === 'granted';
  return (
    <div style={{ ...card, ...(on ? cardOn : {}) }}>
      <span style={{ ...ico, ...(on ? icoOn : {}) }}><Icon size={20} aria-hidden="true" /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ display: 'block', fontSize: 14.5 }}>{title}</b>
        <span style={{ fontSize: 12.5, color: '#5B6170' }}>{text}</span>
        {msg && <span style={{ display: 'block', marginTop: 4, fontSize: 12.5, color: on ? '#157A3C' : '#B42318' }}>{msg}</span>}
      </span>
      {action}
    </div>
  );
}

const card = { display: 'flex', alignItems: 'center', gap: 12, padding: '14px', margin: '0 0 16px', borderRadius: 16, background: '#FFF4EE', border: '1px solid #F6C9B4', color: '#15181F', lineHeight: 1.4 };
const cardOn = { background: '#F0FAF3', border: '1px solid #BFE5CB' };
const ico = { width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: '#F2690D', color: '#fff', flexShrink: 0 };
const icoOn = { background: '#1F9D55' };
const btn = { border: 0, borderRadius: 12, padding: '10px 16px', fontWeight: 800, fontSize: 14, color: '#fff', background: 'linear-gradient(90deg,#F2690D,#A8321F)', flexShrink: 0, cursor: 'pointer' };
const btnGhost = { border: '1px solid #BFE5CB', borderRadius: 12, padding: '9px 14px', fontWeight: 700, fontSize: 13, color: '#157A3C', background: '#fff', flexShrink: 0, cursor: 'pointer' };
