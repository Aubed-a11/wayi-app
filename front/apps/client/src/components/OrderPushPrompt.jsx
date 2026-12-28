import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { enableWebPush, notifPermission, testWebPush, webPushSupported } from '../lib/webpush';

// Juste apres une commande, sur l'ecran de suivi : on propose d'etre prevenu
// quand le livreur arrive. C'est le moment ou les clients acceptent le plus.
const KEY = 'wayi_order_push_asked';

export default function OrderPushPrompt({ token }) {
  const [open, setOpen] = useState(() => {
    if (!token || !webPushSupported() || notifPermission() !== 'default') return false;
    try { return sessionStorage.getItem(KEY) !== '1'; } catch { return true; }
  });
  const [busy, setBusy] = useState(false);
  if (!open) return null;

  const done = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* rien */ } setOpen(false); };
  const yes = async () => {
    setBusy(true);
    try { const r = await enableWebPush(token, { ask: true }); if (r.ok) testWebPush(token); } catch { /* le bandeau reste disponible */ }
    setBusy(false); done();
  };

  return (
    <div role="dialog" aria-label="Être prévenu" style={veil}>
      <div style={card}>
        <div style={icon}><BellRing size={24} aria-hidden="true" /></div>
        <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.25, marginTop: 14, color: '#1C1410' }}>Veux-tu être prévenu quand ton livreur arrive ?</div>
        <p style={{ fontSize: 14.5, lineHeight: 1.55, color: '#4B3F38', margin: '10px 0 18px' }}>
          On t'envoie une notification à chaque étape de ta commande, même téléphone verrouillé. Pas besoin de garder WAYI ouvert.
        </p>
        <button onClick={yes} disabled={busy} style={cta}>{busy ? '...' : 'Oui, préviens-moi'}</button>
        <button onClick={done} style={later}>Non merci</button>
      </div>
    </div>
  );
}

const veil = { position: 'fixed', inset: 0, background: 'rgba(20,12,8,.45)', zIndex: 85, display: 'grid', placeItems: 'center', padding: 20 };
const card = { width: '100%', maxWidth: 380, background: '#fff', borderRadius: 22, padding: '24px 22px 16px', boxShadow: '0 20px 50px rgba(0,0,0,.25)', fontFamily: 'var(--font-body)', textAlign: 'center' };
const icon = { width: 54, height: 54, margin: '0 auto', borderRadius: 18, background: 'var(--brand-light, #FFF1E8)', color: 'var(--brand, #E8641E)', display: 'grid', placeItems: 'center' };
const cta = { width: '100%', border: 0, borderRadius: 14, padding: '14px 16px', background: 'var(--brand, #E8641E)', color: '#fff', fontWeight: 800, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' };
const later = { width: '100%', border: 0, background: 'transparent', color: '#7A6A60', fontWeight: 600, fontSize: 13.5, padding: '12px 0 4px', cursor: 'pointer', fontFamily: 'inherit' };
