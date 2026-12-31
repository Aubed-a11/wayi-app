import { X, Bell, Flame, Coins, UtensilsCrossed, Eye, TrendingUp, Star, Camera, RefreshCw, Receipt, Clock, MapPin, Check, Bike, Phone, Navigation, Plus, Trash2, Pencil, Wallet, ShoppingBag, Trophy, ImagePlus, Lock, LogOut, Store } from 'lucide-react';
import './merchant.css';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { StatusBar, Spinner } from '../components/UI';
import { merchantAPI } from '../api';
import DriverTracking from '../components/DriverTracking';
import { notifyPhone, askNotificationPermission } from '../lib/native';
import { startRinging, stopRinging } from '../lib/ringer';
import PushBanner from '../components/PushBanner';
import { Ico } from '../components/Ico3D';

const PERIODS = [
  { id: 'petit_dejeuner', label: 'Petit-déjeuner' },
  { id: 'dejeuner',       label: 'Déjeuner' },
  { id: 'gouter',         label: 'Goûter' },
  { id: 'diner',          label: 'Dîner' },
];
const CATEGORIES = [
  { id: 'plats_locaux', label: 'Plats locaux' },
  { id: 'healthy',      label: 'Healthy' },
  { id: 'burgers',      label: 'Fast-food' },
  { id: 'grillades',    label: 'Grillades' },
  { id: 'boissons',     label: 'Boissons' },
];

export default function MerchantScreen() {
  const [trackingId, setTrackingId] = useState(null);
  const { state, dispatch, navigate } = useApp();
  const [tab, setTab] = useState('orders');
  const [orderFilter, setOrderFilter] = useState('');
  const [dishModal, setDishModal] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const photoInput = useRef(null);
  const logoInput = useRef(null);
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [orders, setOrders] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [plans, setPlans] = useState({});
  const [myDishes, setMyDishes] = useState([]);
  const [maxDishes, setMaxDishes] = useState(null);
  const [weeklyDishes, setWeeklyDishes] = useState(null);

  useEffect(() => {
    if (!state.merchantToken) navigate('merchant_login');
  }, [state.merchantToken]);

  const seenOrdersRef = useRef(null);
  useEffect(() => { askNotificationPermission(); }, []);
  const loadAll = useCallback(async () => {
    try {
      const [d, o, a, p, dishRes] = await Promise.all([
        merchantAPI.dashboard(), merchantAPI.orders(), merchantAPI.analytics(), merchantAPI.plans(), merchantAPI.dishes(),
      ]);
      setDashboard(d.data);
      // Nouvelle commande pendant que l'appli est en arriere-plan : notification du telephone
      const pending = (o.data.orders || []).filter(x => x.status === 'pending').map(x => x.id);
      const fresh = seenOrdersRef.current ? pending.filter(id => !seenOrdersRef.current.has(id)) : [];
      seenOrdersRef.current = new Set([...(seenOrdersRef.current || []), ...pending]);
      if (fresh.length) notifyPhone(fresh.length > 1 ? `${fresh.length} nouvelles commandes WAYI` : 'Nouvelle commande WAYI', 'Ouvre WAYI Pro pour l\'accepter.');
      setOrders(o.data.orders);
      setAnalytics(a.data);
      setPlans(p.data.plans || {});
      setMyDishes(dishRes.data.dishes);
      setMaxDishes(dishRes.data.maxDishes);
      setWeeklyDishes(dishRes.data.weeklyDishes || null);
    } catch {
      // token invalide → intercepteur gère la déconnexion
    } finally {
      setLoading(false);
    }
  }, []);

  // Sonnerie forte tant qu'une commande attend d'etre acceptee
  useEffect(() => {
    const waiting = (orders || []).some(x => x.status === 'pending');
    if (waiting) startRinging(); else stopRinging();
  }, [orders]);
  useEffect(() => () => stopRinging(), []);

  useEffect(() => {
    if (!state.merchantToken) return;
    loadAll();
    const poll = setInterval(loadAll, 10000); // rafraîchit les commandes automatiquement
    return () => clearInterval(poll);
  }, [state.merchantToken]);

  const [actionError, setActionError] = useState('');
  const [decidingId, setDecidingId] = useState(null); // commande en cours d'accept/reject
  const acceptOrder = async (id) => {
    setActionError('');
    setDecidingId(id);
    try {
      await merchantAPI.updateOrderStatus(id, 'preparing');
      const { data } = await merchantAPI.orders();
      setOrders(data.orders);
    } catch (err) {
      setActionError(err.response?.data?.error || "Impossible d'accepter cette commande pour le moment.");
    } finally {
      setDecidingId(null);
    }
  };

  const rejectOrder = async (id) => {
    setActionError('');
    setDecidingId(id);
    try {
      await merchantAPI.updateOrderStatus(id, 'cancelled');
      const { data } = await merchantAPI.orders();
      setOrders(data.orders);
    } catch (err) {
      setActionError(err.response?.data?.error || 'Impossible de rejeter cette commande.');
    } finally {
      setDecidingId(null);
    }
  };

  const [payBusyId, setPayBusyId] = useState(null);
  const decidePayment = async (id, action) => {
    setActionError(''); setPayBusyId(id);
    try {
      await merchantAPI.decidePayment(id, action);
      const { data } = await merchantAPI.orders();
      setOrders(data.orders);
    } catch (err) {
      setActionError(err.response?.data?.error || 'Action impossible pour le moment.');
    } finally { setPayBusyId(null); }
  };

  // Numéros Mobile Money sur lesquels ce restaurant encaisse
  const [payout, setPayout] = useState({ momoMtn: '', momoMoov: '' });
  const [payoutMode, setPayoutMode] = useState('');
  const [payoutMsg, setPayoutMsg] = useState({ type: '', text: '' });
  const [payoutSaving, setPayoutSaving] = useState(false);
  useEffect(() => {
    if (!state.merchantToken) return;
    merchantAPI.payout().then(({ data }) => { setPayout({ momoMtn: data.momoMtn || '', momoMoov: data.momoMoov || '' }); setPayoutMode(data.mode || ''); }).catch(() => {});
  }, [state.merchantToken]);
  const savePayout = async () => {
    setPayoutSaving(true); setPayoutMsg({ type: '', text: '' });
    try {
      const { data } = await merchantAPI.savePayout(payout);
      setPayout({ momoMtn: data.momoMtn || '', momoMoov: data.momoMoov || '' });
      setPayoutMsg({ type: 'ok', text: 'Numéros enregistrés.' });
    } catch (err) {
      setPayoutMsg({ type: 'err', text: err.response?.data?.error || "Impossible d'enregistrer." });
    } finally { setPayoutSaving(false); }
  };

  const [readyLoadingId, setReadyLoadingId] = useState(null);
  const markReady = async (id) => {
    setActionError('');
    setReadyLoadingId(id);
    try {
      await merchantAPI.updateOrderStatus(id, 'ready');
      const { data } = await merchantAPI.orders();
      setOrders(data.orders);
    } catch (err) {
      setActionError(err.response?.data?.error || 'Impossible de marquer cette commande comme prête.');
    } finally {
      setReadyLoadingId(null);
    }
  };

  // ── Sélection du livreur par le restaurant ──────────────────
  const [driverPickerOrderId, setDriverPickerOrderId] = useState(null);
  const [availableDrivers, setAvailableDrivers] = useState([]);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [assigningDriverId, setAssigningDriverId] = useState(null);

  const openDriverPicker = async (orderId) => {
    setDriverPickerOrderId(orderId);
    setLoadingDrivers(true);
    setActionError('');
    try {
      const { data } = await merchantAPI.availableDrivers(orderId);
      setAvailableDrivers(data.drivers);
    } catch (err) {
      setActionError(err.response?.data?.error || 'Impossible de charger les livreurs disponibles.');
      setDriverPickerOrderId(null);
    } finally {
      setLoadingDrivers(false);
    }
  };

  const assignDriver = async (driverId) => {
    setAssigningDriverId(driverId);
    try {
      await merchantAPI.assignDriver(driverPickerOrderId, driverId);
      setDriverPickerOrderId(null);
      const { data } = await merchantAPI.orders();
      setOrders(data.orders);
    } catch (err) {
      setActionError(err.response?.data?.error || "Impossible d'assigner ce livreur.");
    } finally {
      setAssigningDriverId(null);
    }
  };

  // ── Menu (le restaurant gère ses propres plats) ─────────────
  const emptyDishForm = { period: 'dejeuner', category: 'plats_locaux', name: '', price: '', desc: '', image: '', characteristics: '', advantages: '', benefits: '' };
  const [dishForm, setDishForm] = useState(emptyDishForm);
  const [editingDishId, setEditingDishId] = useState(null);
  const [savingDish, setSavingDish] = useState(false);
  const [dishFormError, setDishFormError] = useState('');

  const startEditDish = (dish) => {
    setEditingDishId(dish.id);
    setDishForm({ period: dish.period, category: dish.category, name: dish.name, price: dish.price, desc: dish.desc || '', image: dish.image || '', characteristics: dish.characteristics || '', advantages: dish.advantages || '', benefits: dish.benefits || '' });
  };
  const cancelEditDish = () => { setEditingDishId(null); setDishForm(emptyDishForm); setDishFormError(''); };

  const submitDish = async () => {
    setDishFormError('');
    if (!dishForm.name || !dishForm.price) { setDishFormError('Nom et prix requis'); return; }
    setSavingDish(true);
    try {
      if (editingDishId) {
        await merchantAPI.updateDish(editingDishId, { ...dishForm, price: Number(dishForm.price) });
      } else {
        await merchantAPI.createDish({ ...dishForm, price: Number(dishForm.price) });
      }
      const { data } = await merchantAPI.dishes();
      setMyDishes(data.dishes);
      setMaxDishes(data.maxDishes);
      setWeeklyDishes(data.weeklyDishes || null);
      cancelEditDish();
      return true;
    } catch (err) {
      setDishFormError(err.response?.data?.error || "Impossible d'enregistrer ce plat.");
      return false;
    } finally {
      setSavingDish(false);
    }
  };

  // Photo réduite dans le navigateur (connexions lentes) puis envoyée
  const toBase64 = (file, max) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.84).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
  const uploadDishPhoto = async (file) => {
    if (!file) return;
    setPhotoBusy(true); setDishFormError('');
    try { const { data } = await merchantAPI.dishPhoto(await toBase64(file, 1280), 'jpg'); setDishForm(x => ({ ...x, image: data.url })); }
    catch (err) { setDishFormError(err.response?.data?.error || "La photo n'a pas pu être envoyée."); }
    finally { setPhotoBusy(false); }
  };
  const uploadLogo = async (file) => {
    if (!file) return;
    setLogoBusy(true); setActionError('');
    try { await merchantAPI.logo(await toBase64(file, 600), 'jpg'); await loadAll(); }
    catch (err) { setActionError(err.response?.data?.error || "Le logo n'a pas pu être envoyé."); }
    finally { setLogoBusy(false); }
  };

  const removeDish = async (id) => {
    try {
      await merchantAPI.removeDish(id);
      const { data } = await merchantAPI.dishes();
      setMyDishes(data.dishes);
      setMaxDishes(data.maxDishes);
      setWeeklyDishes(data.weeklyDishes || null);
    } catch (err) {
      setDishFormError(err.response?.data?.error || 'Impossible de retirer ce plat.');
    }
  };

  // ── Changer mon mot de passe ─────────────────────────────────
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);

  const submitPasswordChange = async () => {
    setPwError(''); setPwSuccess(false);
    if (!pwForm.currentPassword || !pwForm.newPassword) { setPwError('Tous les champs sont requis'); return; }
    if (pwForm.newPassword !== pwForm.confirmPassword) { setPwError('Les nouveaux mots de passe ne correspondent pas'); return; }
    if (pwForm.newPassword.length < 6) { setPwError('Le nouveau mot de passe doit faire au moins 6 caractères'); return; }
    setPwSaving(true);
    try {
      await merchantAPI.changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwSuccess(true);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPwError(err.response?.data?.error || 'Impossible de changer le mot de passe.');
    } finally {
      setPwSaving(false);
    }
  };

  const logout = () => { dispatch({ type: 'MERCHANT_LOGOUT' }); navigate('merchant_login'); };

  const [openBusy, setOpenBusy] = useState(false);
  const toggleOpen = async () => {
    if (!dashboard || openBusy) return;
    const next = dashboard.merchant?.isOpen === false;
    setOpenBusy(true); setActionError('');
    try {
      const { data } = await merchantAPI.setOpen(next);
      setDashboard(d => ({ ...d, merchant: { ...d.merchant, isOpen: data.isOpen } }));
    } catch (e) {
      setActionError(e?.response?.data?.error || "Impossible de changer le statut. Réessaie.");
    } finally { setOpenBusy(false); }
  };

  if (loading || !dashboard) {
    return <div className="screen" style={{ alignItems: 'center', justifyContent: 'center' }}><Spinner size={32} /></div>;
  }

  const m = dashboard.merchant;
  const money = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} FCFA`;
  const moneyShort = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ')} F`;
  const todo = orders.filter(o => o.status === 'pending');
  const cooking = orders.filter(o => ['confirmed', 'preparing'].includes(o.status));
  const out = orders.filter(o => ['ready', 'on_the_way'].includes(o.status));
  const done = orders.filter(o => ['delivered', 'cancelled'].includes(o.status)).slice(0, 20);
  const f = orderFilter || (todo.length ? 'todo' : cooking.length ? 'cooking' : out.length ? 'out' : 'todo');
  const shown = { todo, cooking, out, done }[f];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
  const online = weeklyDishes ? myDishes.filter(x => x.onlineThisWeek).length : myDishes.length;
  const avgPrice = myDishes.length ? Math.round(myDishes.reduce((a, x) => a + Number(x.price || 0), 0) / myDishes.length) : 0;
  const top = analytics?.dishEarnings || [];
  const best = Math.max(1, ...top.map(x => x.revenue || 0));
  const TONE = { pending: 'orange', confirmed: 'amber', preparing: 'amber', ready: 'green', on_the_way: 'green', delivered: 'gray', cancelled: 'red' };
  const LABEL = { pending: 'Nouvelle', confirmed: 'Confirmée', preparing: 'En cuisine', ready: 'Prête', on_the_way: 'En livraison', delivered: 'Livrée', cancelled: 'Refusée' };
  const initialsOf = (n) => (n || 'C').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const openDishForm = (dish) => { if (dish) startEditDish(dish); else cancelEditDish(); setDishModal(true); };

  const hero = {
    orders: { over: greeting, title: m?.restaurantName, sub: todo.length ? `${todo.length} commande${todo.length > 1 ? 's' : ''} à accepter maintenant` : 'Aucune commande en attente. Les nouvelles arrivent avec une alerte.',
      stats: [['À accepter', todo.length, Bell, todo.length > 0], ['En cuisine', cooking.length, Flame], ["Aujourd'hui", moneyShort(dashboard.stats.todayRevenue), Coins]] },
    menu: { over: 'Ma carte', title: 'Mon menu', sub: maxDishes ? `Jusqu'à ${maxDishes} plats avec ton abonnement` : 'Tes plats, tels que les clients les voient',
      stats: [['Plats', `${myDishes.length}${maxDishes ? `/${maxDishes}` : ''}`, UtensilsCrossed], [weeklyDishes ? 'Cette semaine' : 'En ligne', online, Eye, true], ['Prix moyen', avgPrice ? moneyShort(avgPrice) : '-', Coins]] },
    stats: { over: "Chiffre d'affaires du jour", title: money(dashboard.stats.todayRevenue), sub: `${dashboard.stats.todayOrders} commande${dashboard.stats.todayOrders > 1 ? 's' : ''} aujourd'hui`,
      stats: [['Ce mois', moneyShort(dashboard.stats.monthlyRevenue), TrendingUp], [dashboard.stats.reviewCount ? `${dashboard.stats.reviewCount} avis` : "Pas encore d'avis", dashboard.stats.reviewCount ? `${Number(dashboard.stats.rating).toFixed(1)}/5` : 'Nouveau', Star, true]] },
    account: { over: 'Espace restaurant', title: m?.restaurantName, sub: `${m?.name || ''} · ${m?.subscriptionInfo?.label ? `abonnement ${m.subscriptionInfo.label}` : 'offre gratuite'}`, stats: [] },
  }[tab];

  return (
    <div className="screen mr">
      <div className="mr-scroll">
        <header className="mr-hero">
          <StatusBar light />
          <div className="mr-wrap">
            <div className="mr-hero-top">
              {(tab === 'orders' || tab === 'account') && (
                <button className="mr-logo" onClick={tab === 'account' ? () => logoInput.current?.click() : undefined} aria-label={tab === 'account' ? 'Changer le logo' : undefined}>
                  {m?.restaurantLogo ? <img src={m.restaurantLogo} alt="" /> : <span>{initialsOf(m?.restaurantName)}</span>}
                  {tab === 'account' && <i>{logoBusy ? <Spinner size={12} color="#fff" /> : <Camera size={13} aria-hidden="true" />}</i>}
                </button>
              )}
              <div className="mr-hero-id">
                <small>{hero.over}</small>
                <b>{hero.title}</b>
                <span>{hero.sub}</span>
              </div>
              <button className="mr-round" onClick={() => { setLoading(false); loadAll(); }} aria-label="Actualiser"><RefreshCw size={19} aria-hidden="true" /></button>
            </div>
            <button className={`mr-open ${m?.isOpen === false ? 'off' : 'on'}`} onClick={toggleOpen} disabled={openBusy} aria-pressed={m?.isOpen !== false}>
              <span className="mr-open-dot" aria-hidden="true" />
              <span className="mr-open-txt">
                <b>{m?.isOpen === false ? 'Fermé' : 'Ouvert'}</b>
                <small>{m?.isOpen === false ? 'Les clients ne peuvent pas commander tes plats' : 'Les clients peuvent commander tes plats'}</small>
              </span>
              <span className="mr-open-switch" aria-hidden="true"><i /></span>
              {openBusy && <Spinner size={14} color="#fff" />}
            </button>
            {hero.stats.length > 0 && (
              <div className="mr-hero-stats" style={{ gridTemplateColumns: `repeat(${hero.stats.length}, 1fr)` }}>
                {hero.stats.map(([label, val, Icon, hl]) => (
                  <div key={label} className={hl ? 'hl' : ''}><small><Icon size={14} aria-hidden="true" /> {label}</small><b>{val}</b></div>
                ))}
              </div>
            )}
          </div>
          <input ref={logoInput} type="file" accept="image/*" hidden onChange={e => { uploadLogo(e.target.files?.[0]); e.target.value = ''; }} />
        </header>

        <div className="mr-wrap mr-body">
          {actionError && <div className="mr-note warn">{actionError}</div>}
          <PushBanner token={state.merchantToken} what="nouvelle commande" />

          {tab === 'orders' && (
            <>
              <div className="mr-filters">
                {[['todo', 'À accepter', todo.length, 'orange'], ['cooking', 'En cuisine', cooking.length, 'amber'], ['out', 'En route', out.length, 'green'], ['done', 'Terminées', 0, 'gray']].map(([k, label, n, tone]) => (
                  <button key={k} className={f === k ? 'on' : ''} onClick={() => setOrderFilter(k)}><i className={`dot ${tone}`} />{label}{n > 0 && <em>{n}</em>}</button>
                ))}
              </div>
              {shown.length === 0 ? (
                <div className="mr-empty">
                  <span><Receipt size={28} aria-hidden="true" /></span>
                  <b>{{ todo: 'Pas de commande à accepter', cooking: 'Rien en cuisine', out: 'Aucune commande en route', done: 'Pas encore de commande terminée' }[f]}</b>
                  <p>{f === 'todo' ? 'Les nouvelles commandes apparaissent ici, avec une alerte.' : 'Elles apparaîtront ici au fil de la journée.'}</p>
                </div>
              ) : <div className="mr-orders">{shown.map(order => {
                const tone = TONE[order.status] || 'gray';
                const payToMe = order.paymentProvider === 'manual' && order.paymentPayee === 'restaurant' && ['awaiting_payment', 'claimed'].includes(order.paymentStatus);
                const waitWayi = (order.paymentProvider === 'manual' && order.paymentPayee !== 'restaurant' && ['awaiting_payment', 'claimed'].includes(order.paymentStatus)) || (order.paymentProvider === 'kkiapay' && order.paymentStatus !== 'paid');
                return (
                  <article key={order.id} className={`mr-order${order.status === 'pending' ? ' new' : ''}`}>
                    <div className="mr-order-head">
                      <span className={`mr-ini ${tone}`}>{initialsOf(order.customerName)}</span>
                      <div className="mr-order-who">
                        <b>{order.customerName || 'Client'}</b>
                        <small><Clock size={12} aria-hidden="true" /> {new Date(order.createdAt).toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })} · n° {String(order.id).slice(-6).toUpperCase()}</small>
                      </div>
                      <div className="mr-order-amt">
                        <b>{money(order.subtotal ?? order.total)}</b>
                        <span className={`mr-pill ${tone}`}><i />{LABEL[order.status] || order.status}</span>
                      </div>
                    </div>
                    {f !== 'done' && (
                      <>
                        <div className="mr-items">
                          {(order.items || []).map((it, i) => <div key={i}><em>{it.qty}×</em><span>{it.name}</span></div>)}
                          {(order.landmark || order.address) && <div className="mr-where"><MapPin size={13} aria-hidden="true" /> {order.landmark || order.address}</div>}
                        </div>
                        {order.status === 'pending' && payToMe && (
                          <div className="mr-note">
                            {order.paymentStatus === 'claimed' ? `Le client dit avoir envoyé ${money(order.total)} sur ton ${order.paymentTo || 'numéro'}.` : `Paiement ${order.paymentMethod === 'moov' ? 'Moov Money' : 'MTN MoMo'} attendu sur ton numéro : ${money(order.total)}.`}
                            {order.paymentFromPhone ? ` Depuis ${order.paymentFromPhone}.` : ''}{order.paymentClaim?.reference ? ` Réf. ${order.paymentClaim.reference}.` : ''}
                            <div className="mr-acts">
                              <button className="mr-btn ghost" disabled={payBusyId === order.id} onClick={() => decidePayment(order.id, 'reject')}>Pas reçu</button>
                              <button className="mr-btn" disabled={payBusyId === order.id} onClick={() => decidePayment(order.id, 'confirm')}>J'ai reçu l'argent</button>
                            </div>
                          </div>
                        )}
                        {order.status === 'pending' && waitWayi && <div className="mr-note">Paiement en cours de vérification par WAYI. Tu pourras accepter juste après.</div>}
                        {order.status === 'pending' && !payToMe && !waitWayi && (
                          <div className="mr-acts">
                            <button className="mr-btn ghost" onClick={() => rejectOrder(order.id)} disabled={decidingId === order.id}>Refuser</button>
                            <button className="mr-btn" onClick={() => acceptOrder(order.id)} disabled={decidingId === order.id || order.paymentStatus === 'rejected'}>{decidingId === order.id ? <Spinner size={16} color="#fff" /> : <><Check size={17} aria-hidden="true" /> Accepter</>}</button>
                          </div>
                        )}
                        {['confirmed', 'preparing', 'ready', 'on_the_way'].includes(order.status) && (
                          <div className={`mr-driver${order.driver ? ' ok' : ''}`}>
                            <span>{order.driver ? <Bike size={18} aria-hidden="true" /> : <Spinner size={16} />}</span>
                            <p><b>{order.driver ? order.driver.name : 'Recherche du livreur'}</b><small>{order.driver ? (order.status === 'on_the_way' ? 'En route vers le client' : 'Livreur de la commande') : 'WAYI choisit le livreur le plus proche'}</small></p>
                            {order.driver?.phone && <a href={`tel:${order.driver.phone}`} aria-label="Appeler le livreur"><Phone size={17} aria-hidden="true" /></a>}
                          </div>
                        )}
                        {['confirmed', 'preparing'].includes(order.status) && (
                          <div className="mr-acts">
                            {!order.driver && <button className="mr-btn ghost" onClick={() => openDriverPicker(order.id)}><Bike size={16} aria-hidden="true" /> Livreur</button>}
                            <button className="mr-btn" onClick={() => markReady(order.id)} disabled={readyLoadingId === order.id}>{readyLoadingId === order.id ? <Spinner size={16} color="#fff" /> : <><Check size={17} aria-hidden="true" /> Plat prêt</>}</button>
                          </div>
                        )}
                        {['ready', 'on_the_way'].includes(order.status) && (
                          order.driver
                            ? <button className="mr-btn ghost wide" onClick={() => setTrackingId(order.id)}><Navigation size={16} aria-hidden="true" /> Suivre le livreur</button>
                            : <button className="mr-btn ghost wide" onClick={() => openDriverPicker(order.id)}><Bike size={16} aria-hidden="true" /> Choisir un livreur</button>
                        )}
                      </>
                    )}
                  </article>
                );
              })}</div>}
            </>
          )}

          {tab === 'menu' && (
            <>
              {weeklyDishes && (
                <div className="mr-card mr-info"><span className="ico"><RefreshCw size={18} aria-hidden="true" /></span><p>Les clients voient {weeklyDishes} plats par semaine. Chaque lundi à minuit, la carte passe aux {weeklyDishes} suivants.</p></div>
              )}
              {maxDishes && myDishes.length >= maxDishes && <div className="mr-note">Tu as atteint la limite de plats de ton abonnement.</div>}
              {dishFormError && !dishModal && <div className="mr-note warn">{dishFormError}</div>}
              {myDishes.length === 0 ? (
                <div className="mr-empty">
                  <span><UtensilsCrossed size={28} aria-hidden="true" /></span>
                  <b>Ton menu est vide</b>
                  <p>Ajoute tes plats avec une belle photo : ils apparaîtront dans le menu du jour de WAYI.</p>
                  <button className="mr-btn" onClick={() => openDishForm(null)}><Plus size={17} aria-hidden="true" /> Ajouter un plat</button>
                </div>
              ) : (
                <div className="mr-dishes">
                  {myDishes.map(dish => (
                    <div key={dish.id} className="mr-dish" onClick={() => openDishForm(dish)}>
                      <div className="mr-dish-photo" style={dish.image ? { backgroundImage: `url("${dish.image}")` } : undefined}>
                        {!dish.image && <UtensilsCrossed size={26} aria-hidden="true" />}
                        {weeklyDishes && <span className="mr-badge"><i className={dish.onlineThisWeek ? 'green' : dish.onlineNextWeek ? 'amber' : 'gray'} />{dish.onlineThisWeek ? 'En ligne' : dish.onlineNextWeek ? 'Semaine prochaine' : 'Plus tard'}</span>}
                        <button className="mr-del" onClick={e => { e.stopPropagation(); if (window.confirm(`Retirer « ${dish.name} » du menu ?`)) removeDish(dish.id); }} aria-label="Retirer le plat"><Trash2 size={15} aria-hidden="true" /></button>
                      </div>
                      <div className="mr-dish-body">
                        <b>{dish.name}</b>
                        <small>{PERIODS.find(p => p.id === dish.period)?.label} · {CATEGORIES.find(c => c.id === dish.category)?.label}</small>
                        <div><strong>{money(dish.price)}</strong><Pencil size={15} aria-hidden="true" /></div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!(maxDishes && myDishes.length >= maxDishes) && myDishes.length > 0 && (
                <button className="mr-fab" onClick={() => openDishForm(null)}><Plus size={20} aria-hidden="true" /> Ajouter un plat</button>
              )}
            </>
          )}

          {tab === 'stats' && (
            <>
              <div className="mr-stats">
                <div><span className="ico green"><Wallet size={18} aria-hidden="true" /></span><p><b>{money(analytics?.revenue?.net)}</b><small>Net encaissé (après {analytics?.revenue?.commissionRate || `${Math.round((dashboard.commissionRate || 0.15) * 100)}%`})</small></p></div>
                <div><span className="ico blue"><ShoppingBag size={18} aria-hidden="true" /></span><p><b>{money(analytics?.orders?.avgBasket)}</b><small>Panier moyen</small></p></div>
                <div><span className="ico"><Receipt size={18} aria-hidden="true" /></span><p><b>{dashboard.stats.totalOrders}</b><small>Commandes au total</small></p></div>
                <div><span className="ico violet"><Coins size={18} aria-hidden="true" /></span><p><b>{money(dashboard.stats.totalRevenue)}</b><small>Ventes au total</small></p></div>
              </div>
              <div className="mr-dark">
                <span><Trophy size={21} aria-hidden="true" /></span>
                <p><b>{m?.subscriptionInfo?.label ? `Abonnement ${m.subscriptionInfo.label}` : 'Offre gratuite'}</b><small>{dashboard.message}</small></p>
              </div>
              <h3 className="mr-h3">Ce qui se vend {top.length > 0 && <em>{top.length}</em>}</h3>
              {top.length === 0 ? (
                <div className="mr-card mr-info"><span className="ico gray"><TrendingUp size={18} aria-hidden="true" /></span><p>Le classement de tes plats apparaîtra après tes premières livraisons.</p></div>
              ) : (
                <div className="mr-card mr-rank">
                  {top.slice(0, 8).map((p, i) => (
                    <div key={p.name}>
                      <span className={i === 0 ? 'first' : ''}>{i + 1}</span>
                      <div>
                        <p><b>{p.name}</b><strong>{money(p.net)}</strong></p>
                        <i><em style={{ width: `${Math.round(((p.revenue || 0) / best) * 100)}%` }} className={i === 0 ? 'first' : ''} /></i>
                        <small>{p.qty} vendu{p.qty > 1 ? 's' : ''}</small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {analytics?.revenue && (
                <div className="mr-card mr-lines">
                  {[['Ventes brutes', money(analytics.revenue.total)], [`Commission WAYI (${analytics.revenue.commissionRate})`, money(analytics.revenue.platformFees)], ['Net reversé', money(analytics.revenue.net)]].map(([k, v]) => (
                    <div key={k}><span>{k}</span><b>{v}</b></div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'account' && (
            <>
              {!m?.restaurantLogo && (
                <button className="mr-card mr-info clickable" onClick={() => logoInput.current?.click()}><span className="ico"><ImagePlus size={18} aria-hidden="true" /></span><p>Ajoute le logo de ton restaurant pour ton espace et tes reçus.</p></button>
              )}
              <section className="mr-card mr-form">
                <div className="mr-card-head"><span className="ico green"><Wallet size={18} aria-hidden="true" /></span><b>Où tes clients te paient</b></div>
                <p className="mr-muted">
                  {payoutMode === 'kkiapay'
                    ? "Les numéros Mobile Money sur lesquels WAYI te reverse tes ventes. Les clients paient en ligne : tu ne prépares une commande que lorsqu'elle est payée."
                    : "Les numéros Mobile Money qui reçoivent l'argent des commandes. Tu confirmes ensuite la réception dans Commandes. Sans numéro, c'est WAYI qui encaisse."}
                </p>
                <label>Numéro MTN MoMo<input type="tel" placeholder="Ex : 01 42 43 63 87" value={payout.momoMtn} onChange={e => setPayout(p => ({ ...p, momoMtn: e.target.value }))} /></label>
                <label>Numéro Moov Money<input type="tel" placeholder="Ex : 01 94 80 55 22" value={payout.momoMoov} onChange={e => setPayout(p => ({ ...p, momoMoov: e.target.value }))} /></label>
                {payoutMsg.text && <div className={`mr-note ${payoutMsg.type === 'ok' ? 'ok' : 'warn'}`}>{payoutMsg.text}</div>}
                <button className="mr-btn wide" onClick={savePayout} disabled={payoutSaving}>{payoutSaving ? 'Enregistrement...' : 'Enregistrer mes numéros'}</button>
              </section>

              <h3 className="mr-h3">Abonnement</h3>
              <div className="mr-plans">
                {Object.entries(plans).map(([key, plan]) => (
                  <div key={key} className={`mr-plan${m?.subscription?.plan === key ? ' on' : ''}`}>
                    <div><b>{plan.label}</b>{m?.subscription?.plan === key && <span>Mon offre</span>}</div>
                    <strong>{money(plan.price)}<small> / mois</small></strong>
                    <small>Priorité {plan.priority}/3 · jusqu'à {plan.maxDishes || 'illimité'} plats</small>
                  </div>
                ))}
              </div>

              <section className="mr-card mr-form">
                <div className="mr-card-head"><span className="ico blue"><Lock size={18} aria-hidden="true" /></span><b>Changer mon mot de passe</b></div>
                <input placeholder="Mot de passe actuel" type="password" autoComplete="current-password" value={pwForm.currentPassword} onChange={e => setPwForm(x => ({ ...x, currentPassword: e.target.value }))} />
                <input placeholder="Nouveau mot de passe" type="password" autoComplete="new-password" value={pwForm.newPassword} onChange={e => setPwForm(x => ({ ...x, newPassword: e.target.value }))} />
                <input placeholder="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" value={pwForm.confirmPassword} onChange={e => setPwForm(x => ({ ...x, confirmPassword: e.target.value }))} />
                {pwError && <div className="mr-note warn">{pwError}</div>}
                {pwSuccess && <div className="mr-note ok">Mot de passe mis à jour.</div>}
                <button className="mr-btn wide" onClick={submitPasswordChange} disabled={pwSaving}>{pwSaving ? <Spinner size={16} color="#fff" /> : 'Mettre à jour'}</button>
              </section>
              <button className="mr-card mr-logout" onClick={logout}><span className="ico red"><LogOut size={18} aria-hidden="true" /></span> Se déconnecter</button>
            </>
          )}
        </div>
      </div>

      <nav className="mr-nav">
        <div className="mr-nav-brand"><img src="/logo.png" alt="WAYI" /><div><b>WAYI</b><small>Espace restaurant</small></div></div>
        {[['orders', 'Commandes', 'commande', todo.length], ['menu', 'Mon menu', 'plats-locaux'], ['stats', 'Chiffres', 'especes'], ['account', 'Compte', 'a-propos']].map(([k, label, i3, n]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><span><Ico name={i3} size={26} />{n > 0 && <em>{n}</em>}</span>{label}</button>
        ))}
        <div className="mr-nav-foot">{m?.restaurantName}</div>
      </nav>

      {/* Ajout ou modification d'un plat */}
      {dishModal && (
        <div className="mr-sheet-bg" onClick={() => { setDishModal(false); cancelEditDish(); }}>
          <div className="mr-sheet" onClick={e => e.stopPropagation()}>
            <div className="mr-sheet-head"><b>{editingDishId ? 'Modifier le plat' : 'Ajouter un plat'}</b><button onClick={() => { setDishModal(false); cancelEditDish(); }} aria-label="Fermer"><X size={18} aria-hidden="true" /></button></div>
            <div className="mr-form">
              <button className="mr-photo-pick" style={dishForm.image ? { backgroundImage: `url("${dishForm.image}")` } : undefined} onClick={() => photoInput.current?.click()}>
                {photoBusy ? <Spinner size={22} /> : !dishForm.image && <><ImagePlus size={26} aria-hidden="true" /><span>Ajouter une photo</span></>}
                {dishForm.image && !photoBusy && <em><Camera size={14} aria-hidden="true" /> Changer</em>}
              </button>
              <input ref={photoInput} type="file" accept="image/*" hidden onChange={e => { uploadDishPhoto(e.target.files?.[0]); e.target.value = ''; }} />
              <label>Nom du plat<input value={dishForm.name} onChange={e => setDishForm(x => ({ ...x, name: e.target.value }))} placeholder="Ex : poulet braisé, alloco" /></label>
              <div className="mr-two">
                <label>Prix (FCFA)<input type="number" inputMode="numeric" value={dishForm.price} onChange={e => setDishForm(x => ({ ...x, price: e.target.value }))} placeholder="3 500" /></label>
                <label>Moment
                  <select value={dishForm.period} onChange={e => setDishForm(x => ({ ...x, period: e.target.value }))}>{PERIODS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
                </label>
              </div>
              <label>Catégorie
                <select value={dishForm.category} onChange={e => setDishForm(x => ({ ...x, category: e.target.value }))}>{CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
              </label>
              <label>Description<input value={dishForm.desc} onChange={e => setDishForm(x => ({ ...x, desc: e.target.value }))} placeholder="Ce que contient le plat" /></label>
              <details>
                <summary>Plus de détails (facultatif)</summary>
                <textarea rows={3} placeholder="Caractéristiques : ingrédients, taille, cuisson... Une ligne par élément." value={dishForm.characteristics} onChange={e => setDishForm(x => ({ ...x, characteristics: e.target.value }))} />
                <textarea rows={3} placeholder="Avantages : fraîcheur, fait maison..." value={dishForm.advantages} onChange={e => setDishForm(x => ({ ...x, advantages: e.target.value }))} />
                <textarea rows={3} placeholder="Bénéfices : repas complet, gain de temps..." value={dishForm.benefits} onChange={e => setDishForm(x => ({ ...x, benefits: e.target.value }))} />
              </details>
              {dishFormError && <div className="mr-note warn">{dishFormError}</div>}
              <button className="mr-btn wide" onClick={async () => { const ok = await submitDish(); if (ok) setDishModal(false); }} disabled={savingDish || photoBusy}>{savingDish ? <Spinner size={16} color="#fff" /> : editingDishId ? 'Enregistrer' : 'Ajouter au menu'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Sélection du livreur */}
      {driverPickerOrderId && (
        <div className="mr-sheet-bg" onClick={() => setDriverPickerOrderId(null)}>
          <div className="mr-sheet" onClick={e => e.stopPropagation()}>
            <div className="mr-sheet-head"><b>Choisir un livreur</b><button onClick={() => setDriverPickerOrderId(null)} aria-label="Fermer"><X size={18} aria-hidden="true" /></button></div>
            <p className="mr-muted">WAYI propose aussi la course automatiquement au livreur le plus proche.</p>
            {loadingDrivers ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={24} /></div>
              : availableDrivers.length === 0 ? <div className="mr-empty slim"><b>Aucun livreur en ligne</b><p>Réessaie dans quelques minutes.</p></div>
              : availableDrivers.map(d => (
                <button key={d.id} className="mr-drv" onClick={() => assignDriver(d.id)} disabled={assigningDriverId === d.id}>
                  <span className="ico green"><Bike size={18} aria-hidden="true" /></span>
                  <p><b>{d.name}</b><small>{[d.distanceKm != null && `${d.distanceKm} km`, d.rating != null && `note ${d.rating}`].filter(Boolean).join(' · ')}</small></p>
                  {assigningDriverId === d.id ? <Spinner size={16} /> : <strong>Choisir</strong>}
                </button>
              ))}
          </div>
        </div>
      )}
      {trackingId && <DriverTracking orderId={trackingId} onClose={() => setTrackingId(null)} />}
    </div>
  );
}
