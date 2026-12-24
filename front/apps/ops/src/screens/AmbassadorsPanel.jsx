import { useState, useEffect, useCallback } from 'react';
import { Plus, RefreshCw, Users, ShoppingBag, Wallet, BadgePercent, X, Copy, Check, Phone, Mail } from 'lucide-react';
import { Spinner } from '../components/UI';
import { adminAPI } from '../api';

const money = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/\u202f/g, ' ')} F`;
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const isNew = (iso) => iso && Date.now() - new Date(iso) < 24 * 3600 * 1000;

// Codes promo des ambassadrices : chaque inscription et chaque commande passée avec leur code.
export default function AmbassadorsPanel() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await adminAPI.ambassadors.list();
      setList(data.ambassadors);
      setOpen(o => o ?? data.ambassadors[0]?.code ?? null);
    } catch (e) { setError(e.response?.data?.error || 'Impossible de charger les ambassadrices.'); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const create = async () => {
    setFormError(''); setSaving(true);
    try {
      const { data } = await adminAPI.ambassadors.create(form);
      setForm(null); setOpen(data.ambassador.code); load();
    } catch (e) { setFormError(e.response?.data?.error || 'Création impossible.'); }
    finally { setSaving(false); }
  };
  const toggle = async (a) => { try { await adminAPI.ambassadors.setActive(a.code, !a.active); load(); } catch {} };
  const copy = (code) => { try { navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(''), 1500); } catch {} };

  if (!list && !error) return <div className="bo-card"><Spinner /></div>;
  const tot = (list || []).reduce((t, a) => ({ s: t.s + a.signups, b: t.b + a.buyers, o: t.o + a.orders, r: t.r + a.revenue, d: t.d + a.discount }), { s: 0, b: 0, o: 0, r: 0, d: 0 });
  const cur = list?.find(a => a.code === open);

  return (
    <div className="amb">
      {error && <div className="bo-card"><p className="bo-hint">{error}</p></div>}
      <div className="amb-kpis">
        <div className="amb-kpi"><span className="bo-kpi-ico orange"><Users size={20} /></span><div><b>{tot.s}</b><small>Inscrits avec un code ambassadrice</small></div></div>
        <div className="amb-kpi"><span className="bo-kpi-ico green"><ShoppingBag size={20} /></span><div><b>{tot.b}</b><small>Ont commandé ({tot.o} commandes)</small></div></div>
        <div className="amb-kpi"><span className="bo-kpi-ico blue"><Wallet size={20} /></span><div><b>{money(tot.r)}</b><small>Chiffre d'affaires généré</small></div></div>
        <div className="amb-kpi"><span className="bo-kpi-ico violet"><BadgePercent size={20} /></span><div><b>{money(tot.d)}</b><small>Réductions offertes par WAYI</small></div></div>
      </div>

      <div className="bo-card">
        <div className="amb-head">
          <h3>Codes des ambassadrices</h3>
          <div className="amb-actions">
            <button className="bo-btn ghost" onClick={load}><RefreshCw size={16} /> Actualiser</button>
            <button className="bo-btn" onClick={() => { setForm({ name: '', code: '', percent: 15, phone: '', email: '' }); setFormError(''); }}><Plus size={16} /> Nouvelle ambassadrice</button>
          </div>
        </div>
        <div className="amb-codes">
          {list?.map(a => (
            <button key={a.code} className={`amb-code ${open === a.code ? 'on' : ''} ${a.active ? '' : 'off'}`} onClick={() => setOpen(a.code)}>
              <span className="amb-tag">{a.code}</span>
              <b>{a.name}</b>
              <small>-{a.percent} % · {a.signups} inscrit{a.signups > 1 ? 's' : ''} · {a.buyers} client{a.buyers > 1 ? 's' : ''}</small>
              {a.newToday > 0 && <em>{a.newToday} nouveau{a.newToday > 1 ? 'x' : ''} aujourd'hui</em>}
            </button>
          ))}
        </div>
      </div>

      {cur && (
        <div className="bo-card">
          <div className="amb-head">
            <div>
              <h3>{cur.name} <span className="amb-tag big">{cur.code}</span></h3>
              <p className="bo-hint">{cur.label}. Créé le {fmt(cur.createdAt)}. {cur.active ? 'Code actif.' : 'Code désactivé : il ne marche plus à l\'inscription.'}</p>
            </div>
            <div className="amb-actions">
              <button className="bo-btn ghost" onClick={() => copy(cur.code)}>{copied === cur.code ? <Check size={16} /> : <Copy size={16} />} Copier le code</button>
              <button className="bo-btn ghost" onClick={() => toggle(cur)}>{cur.active ? 'Désactiver' : 'Réactiver'}</button>
            </div>
          </div>
          <div className="amb-mini">
            <span><b>{cur.signups}</b> inscrits</span><span><b>{cur.buyers}</b> ont commandé</span>
            <span><b>{cur.orders}</b> commandes</span><span><b>{money(cur.revenue)}</b> de ventes</span><span><b>{money(cur.discount)}</b> de réductions</span>
          </div>
          {cur.people.length === 0 ? (
            <p className="bo-hint">Personne ne s'est encore inscrit avec ce code.</p>
          ) : (
            <div className="amb-table">
              <div className="amb-tr th"><span>Client</span><span>Contact</span><span>Inscrit le</span><span>Commandes</span><span>Dépensé</span><span>Réduction</span></div>
              {cur.people.map(p => (
                <div key={p.id} className="amb-tr">
                  <span><b>{p.name}</b>{isNew(p.createdAt) && <em className="amb-new">Nouveau</em>}</span>
                  <span className="amb-contact">{p.phone && <a href={`tel:${p.phone}`}><Phone size={13} /> {p.phone}</a>}{p.email && <small><Mail size={12} /> {p.email}</small>}</span>
                  <span>{fmt(p.createdAt)}</span>
                  <span>{p.orders}{p.delivered ? <small> ({p.delivered} livrée{p.delivered > 1 ? 's' : ''})</small> : null}</span>
                  <span>{money(p.spent)}</span>
                  <span>{money(p.discount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {form && (
        <div className="bo-modal" onClick={() => setForm(null)}>
          <div className="bo-modal-card" onClick={e => e.stopPropagation()}>
            <div className="bo-modal-head"><h3>Nouvelle ambassadrice</h3><button className="bo-icon-btn" onClick={() => setForm(null)}><X size={18} /></button></div>
            <div className="bo-modal-body"><div className="bo-form">
              <label>Nom de l'ambassadrice<input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></label>
              <div className="two">
                <label>Code promo<input placeholder="Ex. FRANO26" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))} /></label>
                <label>Réduction (%)<input type="number" min="1" max="50" value={form.percent} onChange={e => setForm(f => ({ ...f, percent: e.target.value }))} /></label>
              </div>
              <div className="two">
                <label>Téléphone<input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></label>
                <label>E-mail<input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></label>
              </div>
              <p className="bo-hint">La réduction s'applique sur les plats de la 1re commande et sur la livraison des 3 premières commandes, comme WAYI20.</p>
              {formError && <p className="amb-err">{formError}</p>}
              <button className="bo-btn full" disabled={saving} onClick={create}>{saving ? 'Création…' : 'Créer le code'}</button>
            </div></div>
          </div>
        </div>
      )}
    </div>
  );
}
