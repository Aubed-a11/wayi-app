import { useState, useEffect } from 'react';
import { Smartphone, Wallet, ArrowDownLeft, ArrowUpRight, Check } from 'lucide-react';
import { driversAPI } from '../api';
import { Spinner } from './UI';

const money = (n) => `${Math.round(Math.abs(n || 0)).toLocaleString('fr-FR')} F`;

// Numero Mobile Money du livreur : obligatoire avant de passer en ligne ou d'accepter une course
export function MomoCard({ momo, network, onSaved, required }) {
  const [value, setValue] = useState(momo ? momo.replace('+229', '') : '');
  const [net, setNet] = useState(network || 'mtn');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const save = async () => {
    setError(''); setOk(false); setSaving(true);
    try { const { data } = await driversAPI.setMomo(value, net); setOk(true); onSaved && onSaved(data.momo); }
    catch (err) { setError(err.response?.data?.error || "Impossible d'enregistrer ce numéro."); }
    finally { setSaving(false); }
  };
  return (
    <section className={`dv-card dv-capture${required ? ' dv-momo-req' : ''}`}>
      <div className="dv-card-head"><span className="ico green"><Smartphone size={18} aria-hidden="true" /></span>
        <div><b>{required ? 'Ton numéro Mobile Money' : 'Mon numéro Mobile Money'}</b>
          <small>{required ? 'Obligatoire avant ta première course : tes frais de livraison y sont versés.' : 'Tes frais de livraison sont versés sur ce numéro.'}</small></div></div>
      <div className="dv-chips">
        {[['mtn', 'MTN MoMo'], ['moov', 'Moov Money'], ['celtiis', 'Celtiis Cash']].map(([k, l]) => (
          <button key={k} className={net === k ? 'on' : ''} onClick={() => setNet(k)}>{l}</button>
        ))}
      </div>
      <input placeholder="01 97 00 00 00" inputMode="tel" value={value} onChange={e => setValue(e.target.value)} />
      {error && <div className="dv-note warn">{error}</div>}
      {ok && <div className="dv-note ok"><Check size={15} aria-hidden="true" /> Numéro enregistré.</div>}
      <button className="dv-btn" onClick={save} disabled={saving || !value.trim()}>{saving ? <Spinner size={18} color="#fff" /> : 'Enregistrer mon numéro'}</button>
    </section>
  );
}

// Compte du livreur : ce que WAYI lui doit (paiements en ligne) et ce qu'il doit a WAYI (5 % des courses en especes)
export function ComptePanel({ refreshKey }) {
  const [data, setData] = useState(null);
  useEffect(() => { driversAPI.compte().then(r => setData(r.data)).catch(() => setData({ balance: 0, entries: [] })); }, [refreshKey]);
  if (!data) return <div className="dv-card dv-empty"><Spinner size={18} /></div>;
  const b = data.balance || 0;
  return (
    <section className="dv-card dv-compte">
      <div className="dv-card-head"><span className="ico violet"><Wallet size={18} aria-hidden="true" /></span>
        <div><b>Mon compte WAYI</b><small>Le point est fait chaque fin de journée.</small></div></div>
      <div className={`dv-solde ${b > 0 ? 'plus' : b < 0 ? 'moins' : ''}`}>
        <small>{b > 0 ? 'WAYI te doit' : b < 0 ? 'Tu dois à WAYI' : 'Compte à jour'}</small>
        <b>{money(b)}</b>
      </div>
      {(data.entries || []).length === 0
        ? <p className="dv-compte-vide">Ton historique apparaîtra ici après ta première course : frais dus par WAYI pour les courses payées en ligne, 5 % dus à WAYI pour les courses payées en espèces.</p>
        : <div className="dv-list">{data.entries.map(e => (
            <div key={e.id} className="dv-row">
              <span className={`ico ${e.amount >= 0 ? 'green' : 'red'}`}>{e.amount >= 0 ? <ArrowDownLeft size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}</span>
              <p><b>{e.label}</b><small>{new Date(e.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</small></p>
              <strong className={e.amount >= 0 ? 'plus' : 'moins'}>{e.amount >= 0 ? '+' : '-'}{money(e.amount)}</strong>
            </div>
          ))}</div>}
    </section>
  );
}
