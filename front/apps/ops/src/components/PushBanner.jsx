import { useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { enableWebPush, notifPermission, pushStatus, testWebPush, webPushSupported } from '../lib/webpush';

// Notifications du navigateur, pour tous les comptes.
// - Autorisation deja donnee sur cet appareil : abonnement automatique, sans rien demander.
// - Pas encore demandee : le navigateur la propose au premier toucher sur la page
//   (les navigateurs exigent un geste de la personne, une fois par appareil).
// - Deja activees sur un autre appareil du compte : le bandeau le dit, et le premier
//   toucher les active aussi ici.
export default function PushBanner({ token, what, floating = false }) {
  const [state, setState] = useState(notifPermission());
  const [wanted, setWanted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const asked = useRef(false);
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem('wayi_push_hide') === '1'; } catch { return false; } });

  const activate = async (silentFail = false) => {
    if (asked.current && silentFail) return;
    if (!webPushSupported()) { setMsg(UNSUPPORTED()); return; }
    asked.current = true;
    setBusy(true); setMsg('');
    try {
      const r = await enableWebPush(token, { ask: true });
      if (r.ok) { setState('on'); if (!wanted) testWebPush(token); }
      else if (r.reason === 'denied') { setState('denied'); setMsg("Notifications bloquées : autorise-les dans les réglages du navigateur pour ce site (icône à gauche de l'adresse)."); }
      else if (!silentFail) setMsg('Activation impossible pour le moment, réessaie.');
    } catch { if (!silentFail) setMsg('Activation impossible sur ce navigateur. Essaie avec Chrome.'); }
    setBusy(false);
  };

  useEffect(() => {
    if (!token || !webPushSupported()) return;
    let off = false;
    pushStatus(token).then(s => { if (!off) setWanted(!!s.wanted); });
    if (notifPermission() === 'granted') {
      enableWebPush(token).then(r => { if (!off) setState(r.ok ? 'on' : notifPermission()); }).catch(() => {});
      return () => { off = true; };
    }
    if (notifPermission() !== 'default') return () => { off = true; };
    // Premier toucher n'importe ou sur la page : le navigateur demande l'autorisation
    const once = () => { remove(); activate(true); };
    const remove = () => ['click', 'touchend', 'keydown'].forEach(e => document.removeEventListener(e, once, true));
    ['click', 'touchend', 'keydown'].forEach(e => document.addEventListener(e, once, true));
    return () => { off = true; remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!token) return null;
  if (state === 'on' || state === 'granted') return null;
  if (floating && hidden) return null;

  return (
    <div style={floating ? { ...box, ...float } : box}>
      <BellRing size={18} aria-hidden="true" />
      <span style={{ flex: 1 }}>
        <b style={{ display: 'block' }}>{wanted ? 'Notifications activées sur ton compte' : 'Active les notifications'}</b>
        {wanted
          ? `Active-les aussi sur cet appareil pour être prévenu à chaque ${what}.`
          : `Ton appareil sonnera à chaque ${what}, même écran verrouillé.`}
        {msg && <span style={{ display: 'block', marginTop: 4, color: '#B42318' }}>{msg}</span>}
      </span>
      <button onClick={() => activate(false)} disabled={busy} style={btn}>{busy ? '...' : 'Activer'}</button>
      {floating && <button aria-label="Fermer" onClick={(e) => { e.stopPropagation(); setHidden(true); try { sessionStorage.setItem('wayi_push_hide', '1'); } catch { /* rien */ } }} style={close}><X size={16} /></button>}
    </div>
  );
}

const box = { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', margin: '0 0 14px', borderRadius: 14, background: '#FFF4EE', border: '1px solid #F6C9B4', color: '#2B1A12', fontSize: 13, lineHeight: 1.4 };
const float = { position: 'fixed', left: 12, right: 12, bottom: 96, zIndex: 60, margin: 0, maxWidth: 520, marginInline: 'auto', boxShadow: '0 10px 30px rgba(0,0,0,.15)' };
const close = { border: 0, background: 'transparent', color: '#7A5A4A', padding: 4, cursor: 'pointer', display: 'flex' };
const btn = { border: 0, borderRadius: 10, padding: '9px 14px', background: '#DC3D1F', color: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer' };

// Navigateur sans notifications : on l'explique seulement quand la personne touche « Activer »
function UNSUPPORTED() {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  return ios
    ? "Sur iPhone, Apple n'autorise les notifications que pour WAYI posé sur l'écran d'accueil : touche Partager puis « Sur l'écran d'accueil », ouvre WAYI depuis l'icône et touche Activer."
    : 'Ce navigateur ne gère pas les notifications. Ouvre www.wayibenin.com dans Chrome puis touche Activer.';
}
