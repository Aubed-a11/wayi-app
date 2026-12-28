import { useCallback, useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import api from '../api';
import { useApp } from '../context/AppContext';

// Messages de WAYI deposes dans l'espace du client (boite de notifications du compte).
// Ils s'affichent dans une carte a l'ouverture du site, et toutes les minutes ensuite.
const SEEN_KEY = 'wayi_inbox_seen';

export default function InboxNotice() {
  const { state, navigate } = useApp();
  const [items, setItems] = useState([]);

  const load = useCallback(async () => {
    if (!state.token) return;
    let seen = 0;
    try { seen = Number(localStorage.getItem(SEEN_KEY)) || 0; } catch { /* rien */ }
    try {
      const { data } = await api.get('/notifications', { params: { since: seen } });
      const fresh = (data?.notifications || []).filter(n => n.type === 'announce' && n.at > seen);
      if (fresh.length) setItems(fresh.sort((a, b) => b.at - a.at));
    } catch { /* hors ligne : on reessaiera */ }
  }, [state.token]);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [load]);

  if (!items.length) return null;
  const n = items[0];
  const close = () => {
    try { localStorage.setItem(SEEN_KEY, String(Math.max(...items.map(i => i.at)))); } catch { /* rien */ }
    setItems([]);
  };
  const order = () => { close(); navigate('home'); };

  return (
    <div role="dialog" aria-label={n.title} style={veil} onClick={close}>
      <div style={card} onClick={e => e.stopPropagation()}>
        <button aria-label="Fermer" onClick={close} style={xBtn}><X size={18} /></button>
        <div style={icon}><BellRing size={22} aria-hidden="true" /></div>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--brand)', marginTop: 12 }}>Message de WAYI</div>
        <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.25, marginTop: 4, color: '#1C1410' }}>{n.title}</div>
        <p style={{ fontSize: 14.5, lineHeight: 1.55, color: '#4B3F38', margin: '10px 0 18px', whiteSpace: 'pre-line' }}>{n.body}</p>
        <button onClick={order} style={cta}>Je commande</button>
        <button onClick={close} style={later}>Plus tard</button>
      </div>
    </div>
  );
}

const veil = { position: 'fixed', inset: 0, background: 'rgba(20,12,8,.45)', zIndex: 80, display: 'grid', placeItems: 'center', padding: 20 };
const card = { position: 'relative', width: '100%', maxWidth: 380, background: '#fff', borderRadius: 22, padding: '24px 22px 16px', boxShadow: '0 20px 50px rgba(0,0,0,.25)', fontFamily: 'var(--font-body)' };
const icon = { width: 48, height: 48, borderRadius: 16, background: 'var(--brand-light, #FFF1E8)', color: 'var(--brand, #E8641E)', display: 'grid', placeItems: 'center' };
const xBtn = { position: 'absolute', top: 12, right: 12, border: 0, background: 'transparent', color: '#7A6A60', padding: 6, cursor: 'pointer', display: 'flex' };
const cta = { width: '100%', border: 0, borderRadius: 14, padding: '14px 16px', background: 'var(--brand, #E8641E)', color: '#fff', fontWeight: 800, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' };
const later = { width: '100%', border: 0, background: 'transparent', color: '#7A6A60', fontWeight: 600, fontSize: 13.5, padding: '12px 0 4px', cursor: 'pointer', fontFamily: 'inherit' };
