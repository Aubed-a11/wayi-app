import { useState, useEffect, useCallback, useRef } from 'react';
import { Star, X, Camera, ChevronRight, Trash2, LogOut, Pencil, User as UserIco, Phone, Mail, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { preparePhoto } from '../lib/photo';
import { useApp } from '../context/AppContext';
import { StatusBar, BottomNav, Spinner, Ico, ico } from '../components/UI';
import { DishImg, Empty, fcfa, toCartItem } from '../components/Wayi';
import AddressSheet from '../components/AddressSheet';
import NotifCard from '../components/NotifCard';
import { ordersAPI, authAPI, aiAPI } from '../api';
import { useBackClose } from '../lib/native';

const STATUS_CONFIG = {
  pending:    { label: 'En attente',     cls: '' },
  confirmed:  { label: 'Confirmée',      cls: 'live' },
  preparing:  { label: 'En préparation', cls: 'live' },
  ready:      { label: 'Prête',          cls: 'live' },
  on_the_way: { label: 'En route',       cls: 'live' },
  delivered:  { label: 'Livrée',         cls: 'ok' },
  cancelled:  { label: 'Annulée',        cls: 'ko' },
};

export default function ProfileScreen() {
  const { state, dispatch, navigate } = useApp();
  const user = state.user;
  const [orders, setOrders] = useState([]);
  const [tab, setTab] = useState(null);
  useBackClose(!!tab, () => setTab(null));
  const [favorites, setFavorites] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showAddresses, setShowAddresses] = useState(false);
  // Ce que Yivi a retenu des gouts du client (consultable et modifiable)
  const [prefs, setPrefs] = useState(null);
  const loadPrefs = useCallback(() => { aiAPI.profile().then(({ data }) => setPrefs(data)).catch(() => setPrefs({ aime: [], evite: [], budgetMax: null, notes: [] })); }, []);
  const forget = async (type, valeur) => {
    try { await aiAPI.forget(type, valeur); loadPrefs(); } catch { /* on garde l'affichage tel quel */ }
  };
  const [loadError, setLoadError] = useState(false);
  const photoInput = useRef(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);
  // Modifier le profil : nom, telephone, e-mail (avec code envoye a la nouvelle adresse)
  const [edit, setEdit] = useState(null); // null | { name, phone, email, step: 'form'|'code', code, devCode, busy, err, ok }
  const openEdit = () => setEdit({ name: user?.name || '', phone: (user?.phone || '').replace(/^\+229/, ''), email: '', step: 'form', code: '', busy: false, err: '', ok: '' });
  const upd = (patch) => setEdit(e => ({ ...e, ...patch }));

  // ── Abonnement client ────────────────────────────────────────
  const [subPlans, setSubPlans] = useState(null);
  const [subscribing, setSubscribing] = useState(null);
  const [subError, setSubError] = useState('');
  const [subMethod, setSubMethod] = useState('mtn_momo');
  const [subPendingMsg, setSubPendingMsg] = useState('');
  const [subChecking, setSubChecking] = useState(false);
  const [subPhone, setSubPhone] = useState(user?.phone || '');

  useEffect(() => {
    if (tab === 'subscription' && !subPlans) {
      authAPI.subscriptionPlans().then(({ data }) => setSubPlans(data.plans)).catch(() => {});
    }
  }, [tab, subPlans]);

  const subscribeToPlan = async (plan) => {
    setSubError('');
    if (subMethod !== 'card' && !subPhone.trim()) { setSubError('Renseigne ton numéro Mobile Money pour payer.'); return; }
    setSubscribing(plan);
    try {
      const { data } = await authAPI.subscribe(plan, subMethod, subMethod === 'card' ? undefined : subPhone.trim());
      if (data.pending) { setSubPendingMsg(data.message); }
      else { setSubPendingMsg(''); dispatch({ type: 'SET_USER', payload: { ...user, subscription: data.subscription } }); }
    } catch (err) {
      setSubError(err.response?.data?.error || "Impossible de finaliser l'abonnement.");
    } finally {
      setSubscribing(null);
    }
  };

  const confirmSubscription = async () => {
    setSubError('');
    setSubChecking(true);
    try {
      const { data } = await authAPI.subscribeConfirm();
      setSubPendingMsg('');
      dispatch({ type: 'SET_USER', payload: { ...user, subscription: data.subscription } });
    } catch (err) {
      setSubError(err.response?.data?.error || 'Impossible de vérifier le paiement.');
    } finally {
      setSubChecking(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { data } = await ordersAPI.list();
      setOrders(data?.orders || []);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const logout = () => dispatch({ type: 'LOGOUT' });

  // Photo de profil (facultative)
  const changePhoto = async (file) => {
    if (!file) return;
    setPhotoBusy(true); setPhotoMenu(false);
    try {
      const photo = await preparePhoto(file);
      const { data } = await authAPI.uploadPhoto({ data: photo.data, ext: photo.ext });
      dispatch({ type: 'SET_USER', payload: { ...user, photo: data.url } });
      toast.success('Photo de profil mise à jour');
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || "Impossible d'envoyer la photo.");
    } finally { setPhotoBusy(false); }
  };
  const saveIdentity = async () => {
    const name = edit.name.trim();
    if (name.length < 2) return upd({ err: 'Indique ton nom.' });
    upd({ busy: true, err: '', ok: '' });
    try {
      const { data } = await authAPI.updateProfile({ name, phone: edit.phone.trim() || undefined });
      dispatch({ type: 'SET_USER', payload: { ...user, ...data.user } });
      upd({ busy: false, ok: 'Profil enregistré.' });
      toast.success('Profil mis à jour');
    } catch (err) { upd({ busy: false, err: err.response?.data?.error || "Impossible d'enregistrer." }); }
  };
  const startEmail = async () => {
    upd({ busy: true, err: '', ok: '' });
    try {
      const { data } = await authAPI.emailStart(edit.email.trim());
      upd({ busy: false, step: 'code', devCode: data.devCode || '', code: data.devCode || '', ok: `Code envoyé à ${data.email}` });
    } catch (err) { upd({ busy: false, err: err.response?.data?.error || "Impossible d'envoyer le code." }); }
  };
  const verifyEmail = async () => {
    upd({ busy: true, err: '' });
    try {
      const { data } = await authAPI.emailVerify(edit.code.trim());
      dispatch({ type: 'LOGIN', payload: { token: data.token, user: { ...user, ...data.user } } });
      upd({ busy: false, step: 'form', email: '', code: '', ok: 'Adresse e-mail mise à jour.' });
      toast.success('Adresse e-mail mise à jour');
    } catch (err) { upd({ busy: false, err: err.response?.data?.error || 'Code incorrect.' }); }
  };
  const removePhoto = async () => {
    setPhotoMenu(false); setPhotoBusy(true);
    try { await authAPI.deletePhoto(); dispatch({ type: 'SET_USER', payload: { ...user, photo: null } }); }
    catch { toast.error('Impossible de retirer la photo.'); }
    finally { setPhotoBusy(false); }
  };

  // Uniquement des entrees qui font vraiment quelque chose
  useEffect(() => {
    if (tab === 'favorites' && !favorites) authAPI.favorites().then(({ data }) => setFavorites(data?.dishes || [])).catch(() => setFavorites([]));
    if (tab === 'prefs' && !prefs) loadPrefs();
  }, [tab, favorites, prefs, loadPrefs]);

  if (!user) {
    return (
      <div className="screen">
        <StatusBar />
        <Empty Icon={ico('profil')} title="Mon profil" text="Connecte-toi pour retrouver tes commandes, tes adresses et tes favoris." action={() => navigate('login')} actionLabel="Se connecter" />
        <BottomNav />
      </div>
    );
  }

  const delivered = orders.filter(o => o.status === 'delivered');
  const active = orders.filter(o => !['delivered', 'cancelled'].includes(o.status));
  const spent = delivered.reduce((sum, o) => sum + (o.total || 0), 0);
  const subActive = user.subscription?.active && new Date(user.subscription.expiresAt) > new Date();

  const MENU = [
    { key: 'orders', Icon: ico('historique'), label: 'Mes commandes', sub: active.length ? `${active.length} en cours` : null },
    { key: 'addresses', Icon: ico('adresse'), label: 'Mes adresses', sub: `${user.addresses?.length || 0} adresse(s)` },
    { key: 'subscription', Icon: ico('abonnement'), label: 'Abonnement livraison', sub: subActive ? `Actif jusqu'au ${new Date(user.subscription.expiresAt).toLocaleDateString('fr-FR')}` : 'Livraison gratuite pendant 7 ou 30 jours' },
    { key: 'favorites', Icon: ico('favoris'), label: 'Favoris' },
    { key: 'prefs', Icon: ico('gouts'), label: 'Mes goûts retenus par Yivi' },
    { key: 'help', Icon: ico('support'), label: 'Aide & Support' },
    { key: 'about', Icon: ico('a-propos'), label: 'À propos de WAYI' },
    { key: 'logout', Icon: ico('deconnexion'), label: 'Se déconnecter' },
  ];
  const openItem = (k) => {
    if (k === 'addresses') return setShowAddresses(true);
    if (k === 'help') return navigate('ai');
    if (k === 'logout') return logout();
    setTab(k);
  };
  const TITLES = { orders: 'Mes commandes', subscription: 'Abonnement livraison', favorites: 'Favoris', prefs: 'Mes goûts', about: 'À propos de WAYI' };

  // ── Sous-page ──────────────────────────────────────────────
  if (tab) {
    return (
      <div className="screen">
        <StatusBar />
        <div className="w-topbar">
          <button className="ct-back" onClick={() => setTab(null)}>Retour</button>
          <div className="w-topbar-title">{TITLES[tab]}</div><span style={{ width: 70 }} />
        </div>
        <div className="w-scroll"><div className="w-pad">

          {tab === 'orders' && (loading ? <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={26} /></div>
            : loadError ? <Empty Icon={ico('historique')} title="Historique indisponible" text="Vérifie ta connexion." action={load} actionLabel="Réessayer" />
            : orders.length === 0 ? <Empty Icon={ico('commande')} title="Aucune commande" text="Tes commandes apparaîtront ici." action={() => navigate('home')} actionLabel="Commander" />
            : orders.map(order => {
              const sc = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending;
              return (
                <div key={order.id} className="w-order-row" onClick={() => {
                  const batch = orders.filter(o => o.batchId && o.batchId === order.batchId);
                  dispatch({ type: 'SET_ACTIVE_ORDERS', payload: batch.length ? batch : [order] });
                  navigate('track');
                }}>
                  <span style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--brand-light)', color: 'var(--brand)', display: 'grid', placeItems: 'center', flexShrink: 0 }}><Ico name="scooter" size={30} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(order.items || []).map(i => `${i.qty} x ${i.name}`).join(', ')}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--gray)' }}>{new Date(order.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</div>
                    {order.dishRating && <div style={{ display: 'flex', gap: 1, marginTop: 2, color: 'var(--brand)' }}>{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={12} strokeWidth={1.8} fill={i < order.dishRating ? 'currentColor' : 'none'} aria-hidden="true" />)}</div>}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="w-price" style={{ fontSize: 14, marginBottom: 4 }}>{fcfa(order.total)}</div>
                    <span className={`w-status ${sc.cls}`}>{sc.label}</span>
                  </div>
                </div>
              );
            }))}

          {tab === 'subscription' && (
          <>
            <div style={{ color: 'var(--gray)', fontSize: 13, marginBottom: 16, lineHeight: 1.5 }}>
              Abonne-toi pour profiter de la livraison gratuite sur toutes tes commandes pendant la durée de l'abonnement.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              <select value={subMethod} onChange={e => { setSubMethod(e.target.value); setSubError(''); }}>
                <option value="mtn_momo">MTN MoMo</option>
                <option value="moov">Moov Money</option>
                <option value="card">Carte bancaire</option>
              </select>
              {subMethod !== 'card' && (
                <input type="tel" placeholder="Numéro Mobile Money" value={subPhone} onChange={e => { setSubPhone(e.target.value); setSubError(''); }} />
              )}
            </div>
            {subPlans && Object.entries(subPlans).map(([key, plan]) => (
              <div key={key} style={{
                background: 'var(--white)', borderRadius: 'var(--r-lg)',
                border: `${user?.subscription?.plan === key && user?.subscription?.active ? '2px' : '1px'} solid ${user?.subscription?.plan === key && user?.subscription?.active ? 'var(--emerald)' : 'var(--border)'}`,
                padding: '16px', marginBottom: 12,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 16 }}>{plan.label}</span>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 900, color: 'var(--emerald)', fontSize: 16 }}>{plan.price.toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0')} F</div>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--gray)', marginBottom: 12 }}>{plan.benefit}</div>
                <button
                  onClick={() => subscribeToPlan(key)}
                  disabled={subscribing === key}
                  className="btn btn-primary"
                  style={{ padding: 10, fontSize: 13 }}
                >
                  {subscribing === key ? <Spinner size={16} color="#fff" /> : "S'abonner"}
                </button>
              </div>
            ))}
            {user?.subscription?.active && new Date(user.subscription.expiresAt) > new Date() && (
              <div style={{ background: 'var(--emerald-light)', borderRadius: 'var(--r-md)', padding: '12px 14px', fontSize: 12, color: 'var(--emerald-dark)', fontWeight: 600 }}>
                Abonnement actif jusqu'au {new Date(user.subscription.expiresAt).toLocaleDateString('fr')}.
              </div>
            )}
            {subPendingMsg && (
              <div style={{ background: '#fff8e6', border: '1px solid #f0d98c', borderRadius: 'var(--r-md)', padding: '12px 14px', fontSize: 12, color: '#8a6d1a', marginTop: 8 }}>
                <div style={{ marginBottom: 10 }}>{subPendingMsg}</div>
                <button onClick={confirmSubscription} disabled={subChecking} className="btn btn-primary" style={{ padding: 10, fontSize: 13 }}>
                  {subChecking ? <Spinner size={16} color="#fff" /> : 'Vérifier mon paiement'}
                </button>
              </div>
            )}
            {subError && <div style={{ color: 'var(--danger)', fontSize: 12, fontWeight: 600, marginTop: 8 }}>{subError}</div>}
          </>
          )}

          {tab === 'favorites' && (!favorites ? <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={26} /></div>
            : favorites.length === 0 ? <Empty Icon={ico('favoris')} title="Pas encore de favoris" text="Touche le cœur sur la fiche d'un plat pour le retrouver ici." action={() => navigate('explore')} actionLabel="Explorer les plats" />
            : favorites.map(d => (
              <div key={d.id} className="w-cart-item" style={{ cursor: 'pointer' }} onClick={() => { dispatch({ type: 'SET_ACTIVE_DISH', payload: d }); navigate('dish'); }}>
                <DishImg src={d.image} iconSize={20} />
                <div className="w-cart-info">
                  <div className="w-cart-name">{d.name}</div>
                  <div className="w-price">{fcfa(d.price)}</div>
                </div>
                <button className="w-add" onClick={e => { e.stopPropagation(); dispatch({ type: 'CART_ADD', payload: { item: toCartItem(d) } }); }}>Ajouter</button>
              </div>
            )))}

          {tab === 'prefs' && (
            <div className="w-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 13, color: 'var(--gray)', marginBottom: 12, lineHeight: 1.5 }}>Ce que tu as dit à Yivi sur tes goûts. Touche la croix pour qu'elle l'oublie.</div>
                {!prefs ? <Spinner size={18} /> : (() => {
                  const chips = [
                    ...prefs.aime.map(v => ({ type: 'aime', v, label: `Aime : ${v}` })),
                    ...prefs.evite.map(v => ({ type: 'evite', v, label: `Évite : ${v}` })),
                    ...(prefs.budgetMax ? [{ type: 'budget', v: 'budget', label: `Budget : ${prefs.budgetMax.toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0')} FCFA` }] : []),
                    ...prefs.notes.map(v => ({ type: 'note', v, label: v })),
                  ];
                  if (!chips.length) return <div style={{ fontSize: 13, color: 'var(--gray)', lineHeight: 1.5 }}>Rien pour l'instant. Dis à Yivi ce que tu aimes ou ce que tu ne manges pas, elle s'en souviendra pour ses prochaines propositions.</div>;
                  return (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {chips.map(c => (
                        <span key={c.type + c.v} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--cream)', border: '1px solid var(--border)', borderRadius: 'var(--r-full)', padding: '6px 6px 6px 12px', fontSize: 12.5 }}>
                          {c.label}
                          <button onClick={() => forget(c.type, c.v)} aria-label={`Oublier ${c.label}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 2, color: 'var(--gray)' }}><X size={14} aria-hidden="true" /></button>
                        </span>
                      ))}
                    </div>
                  );
                })()}
            </div>
          )}

          {tab === 'about' && (
            <div className="w-card" style={{ padding: 18, fontSize: 14, lineHeight: 1.6, color: '#4F4641' }}>
              <img src="/icon-192.png" alt="" style={{ width: 64, height: 64, borderRadius: 18, display: 'block', marginBottom: 12 }} />
              <p style={{ margin: '0 0 10px' }}><b style={{ color: 'var(--ink)' }}>WAYI</b> compose chaque jour un menu avec des plats de restaurants partenaires, du petit-déjeuner au dîner, et te les livre.</p>
              <p style={{ margin: '0 0 10px' }}>Yivi, l'assistante de l'appli, t'aide à choisir, remplit ton panier et suit ta livraison.</p>
              <p style={{ margin: 0, color: 'var(--gray)', fontSize: 12.5 }}>Version 1.0 · wayibenin.com</p>
            </div>
          )}
        </div></div>
        <AddressSheet open={showAddresses} onClose={() => setShowAddresses(false)} />
        <BottomNav />
      </div>
    );
  }

  // ── Page principale du profil ──────────────────────────────
  const initial = (user.name || 'W').trim().charAt(0).toUpperCase();
  const since = user.createdAt ? new Date(user.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : null;
  const spentTxt = spent >= 100000 ? `${Math.round(spent / 1000)}k` : spent.toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0');
  const row = (key) => MENU.find(m => m.key === key);
  const GROUPS = [
    ['Mon compte', ['subscription', 'prefs']],
    ['Aide', ['help', 'about']],
  ];
  return (
    <div className="screen">
      <div className="w-scroll">
        <header className="pf-head">
          <span className="pf-glow g1" aria-hidden="true" /><span className="pf-glow g2" aria-hidden="true" />
          <div className="pf-top">
            <span className="pf-title">Mon profil</span>
            <button className="pf-round" onClick={() => setShowAddresses(true)} aria-label="Réglages de livraison"><Ico name="parametres" size={24} /></button>
          </div>
          <div className="pf-id">
            <button className="pf-avatar" onClick={() => (user.photo ? setPhotoMenu(true) : photoInput.current?.click())} aria-label={user.photo ? 'Changer ma photo' : 'Ajouter une photo'}>
              {user.photo ? <img src={user.photo} alt="" /> : <span>{initial}</span>}
              <i>{photoBusy ? <Spinner size={14} color="#fff" /> : <Camera size={15} aria-hidden="true" />}</i>
            </button>
            <h1>{user.name}</h1>
            <p>{user.email || user.phone}</p>
            <button className="pf-edit" onClick={openEdit}><Pencil size={14} aria-hidden="true" /> Modifier mon profil</button>
            <div className="pf-badges">
              {subActive && <span className="pf-badge gold"><Ico name="abonnement" size={16} /> Abonné livraison</span>}
              {since && <span className="pf-badge">Membre depuis {since}</span>}
              {!user.photo && !photoBusy && <button className="pf-badge add" onClick={() => photoInput.current?.click()}><Camera size={13} aria-hidden="true" /> Ajouter une photo</button>}
            </div>
          </div>
          <input ref={photoInput} type="file" accept="image/*" hidden onChange={e => { changePhoto(e.target.files?.[0]); e.target.value = ''; }} />
        </header>

        <div className="pf-stats">
          {[['valide', loading ? '...' : delivered.length, delivered.length > 1 ? 'Livrées' : 'Livrée'],
            ['livraison', loading ? '...' : active.length, 'En cours'],
            ['especes', loading ? '...' : spentTxt, 'FCFA dépensés']].map(([i, v, l]) => (
            <div key={l}><Ico name={i} size={30} /><b>{v}</b><small>{l}</small></div>
          ))}
        </div>

        <div className="w-pad">
          {active.length > 0 && (
            <button className="pf-live" onClick={() => { dispatch({ type: 'SET_ACTIVE_ORDERS', payload: active }); navigate('track'); }}>
              <span className="pf-live-dot" aria-hidden="true" />
              <span><b>{active.length > 1 ? `${active.length} commandes en cours` : 'Ta commande est en cours'}</b><small>Suis ton livreur en direct</small></span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          )}

          {!user.phone && (
            <button className="pf-warn" onClick={openEdit}>
              <Ico name="telephone" size={34} />
              <span><b>Ajoute ton numéro de téléphone</b><small>Le livreur t'appelle à son arrivée.</small></span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}

          <NotifCard token={state.token} />

          <div className="pf-quick">
            {[['orders', 'historique', 'Commandes'], ['addresses', 'adresse', 'Adresses'], ['favorites', 'favoris', 'Favoris'], ['help', 'yivi', 'Yivi']].map(([k, i, l]) => (
              <button key={k} onClick={() => openItem(k)}><span><Ico name={i} size={34} /></span>{l}</button>
            ))}
          </div>

          {GROUPS.map(([title, keys]) => (
            <section key={title} className="pf-group">
              <h2>{title}</h2>
              <div className="pf-list">
                {keys.map(row).filter(Boolean).map(({ key, Icon, label, sub }) => (
                  <button key={key} className="pf-row" onClick={() => openItem(key)}>
                    <span className="pf-row-ico"><Icon size={22} /></span>
                    <span className="pf-row-txt">{label}{sub && <small>{sub}</small>}</span>
                    <ChevronRight size={18} className="pf-chev" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          ))}

          <button className="pf-logout" onClick={logout}><LogOut size={18} aria-hidden="true" /> Se déconnecter</button>
          <p className="pf-version">WAYI Bénin · Les bons plats, livrés chez toi</p>
        </div>
      </div>

      {photoMenu && (
        <div className="pf-sheet-bg" onClick={() => setPhotoMenu(false)}>
          <div className="pf-sheet" onClick={e => e.stopPropagation()}>
            <img src={user.photo} alt="" className="pf-sheet-img" />
            <button className="pf-sheet-btn" onClick={() => photoInput.current?.click()}><Camera size={18} aria-hidden="true" /> Changer de photo</button>
            <button className="pf-sheet-btn danger" onClick={removePhoto}><Trash2 size={18} aria-hidden="true" /> Retirer la photo</button>
            <button className="pf-sheet-btn ghost" onClick={() => setPhotoMenu(false)}>Annuler</button>
          </div>
        </div>
      )}
      {edit && (
        <div className="pf-sheet-bg" onClick={() => !edit.busy && setEdit(null)}>
          <div className="pf-sheet pf-form" onClick={e => e.stopPropagation()}>
            <div className="pf-form-head"><b>Modifier mon profil</b><button onClick={() => setEdit(null)} aria-label="Fermer"><X size={18} aria-hidden="true" /></button></div>
            <label className="pf-field"><span>Nom</span>
              <div><UserIco size={18} aria-hidden="true" /><input value={edit.name} onChange={e => upd({ name: e.target.value, err: '', ok: '' })} placeholder="Ton nom" autoComplete="name" /></div>
            </label>
            <label className="pf-field"><span>Téléphone</span>
              <div><Phone size={18} aria-hidden="true" /><em>+229</em><input value={edit.phone} onChange={e => upd({ phone: e.target.value, err: '', ok: '' })} placeholder="01 97 00 00 00" inputMode="tel" autoComplete="tel" /></div>
              <small>Le livreur t'appelle sur ce numéro à son arrivée.</small>
            </label>
            <button className="pf-save" onClick={saveIdentity} disabled={edit.busy}>{edit.busy && edit.step === 'form' && !edit.email ? <Spinner size={18} color="#fff" /> : 'Enregistrer'}</button>

            <div className="pf-sep" />
            <div className="pf-field"><span>Adresse e-mail</span>
              <div className="pf-mail-now"><Mail size={18} aria-hidden="true" /><b>{user.email || 'Aucune'}</b></div>
            </div>
            {edit.step === 'form' ? (
              <>
                <label className="pf-field"><span>Nouvelle adresse</span>
                  <div><Mail size={18} aria-hidden="true" /><input type="email" value={edit.email} onChange={e => upd({ email: e.target.value, err: '', ok: '' })} placeholder="nouvelle@exemple.com" autoComplete="email" /></div>
                  <small>On t'envoie un code sur cette nouvelle adresse pour la confirmer.</small>
                </label>
                <button className="pf-save ghost" onClick={startEmail} disabled={edit.busy || !edit.email.trim()}>{edit.busy && edit.email ? <Spinner size={18} /> : 'Recevoir le code'}</button>
              </>
            ) : (
              <>
                <label className="pf-field"><span>Code reçu sur {edit.email}</span>
                  <div><ShieldCheck size={18} aria-hidden="true" /><input value={edit.code} onChange={e => upd({ code: e.target.value.replace(/\D/g, '').slice(0, 6), err: '' })} placeholder="6 chiffres" inputMode="numeric" autoComplete="one-time-code" /></div>
                </label>
                <button className="pf-save" onClick={verifyEmail} disabled={edit.busy || edit.code.length !== 6}>{edit.busy ? <Spinner size={18} color="#fff" /> : 'Confirmer la nouvelle adresse'}</button>
                <button className="pf-link" onClick={() => upd({ step: 'form', code: '', ok: '', err: '' })}>Changer d'adresse ou renvoyer un code</button>
              </>
            )}
            {edit.err && <p className="pf-msg err">{edit.err}</p>}
            {edit.ok && !edit.err && <p className="pf-msg ok">{edit.ok}</p>}
          </div>
        </div>
      )}
      <AddressSheet open={showAddresses} onClose={() => setShowAddresses(false)} />
      <BottomNav />
    </div>
  );
}
