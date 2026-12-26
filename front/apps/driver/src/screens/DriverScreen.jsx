import { useState, useEffect, useRef, useCallback } from 'react';
import { Navigation, MapPin, Star, Power, Coins, Route, Store, Check, Wallet, Trophy, Bike, ClipboardList, Lock, LogOut, Home, User, Timer } from 'lucide-react';
import './driver.css';
import { useApp } from '../context/AppContext';
import { StatusBar, Spinner } from '../components/UI';
import { driversAPI } from '../api';
import { getSocket, disconnectSocket } from '../socket';
import { watchPosition, getPositionOnce, gpsMessage } from '../lib/gps';
import { notifyPhone, askNotificationPermission } from '../lib/native';
import PushBanner from '../components/PushBanner';
import { MomoCard, ComptePanel } from '../components/DriverMoney';

// Gain du livreur sur une course : frais de livraison moins 5 % pour WAYI
const gain = (fee) => { const f = Math.round(fee || 0); return f - Math.round(f * 0.05); };

const CAPTURE_LABELS = { apartment: 'Appartement', house: 'Maison', office: 'Bureau', compound: 'Concession', shop: 'Boutique', easy: 'Facile', moderate: 'Moyen', difficult: 'Difficile' };
const CAPTURE_FIELDS = [
  { key: 'buildingType',     label: 'Type de bâtiment', options: ['apartment', 'house', 'office', 'compound', 'shop'] },
  { key: 'accessDifficulty', label: 'Accès',            options: ['easy', 'moderate', 'difficult'] },
];

// Repère donné par le client + bouton qui ouvre sa position dans Google Maps (ou l'appli Maps du téléphone).
function DeliveryPoint({ landmark, mapsLink }) {
  if (!landmark && !mapsLink) return null;
  return (
    <div className="delivery-point">
      {landmark && <div className="delivery-landmark"><MapPin size={13} aria-hidden="true" /> Repère : {landmark}</div>}
      {mapsLink && (
        <a className="maps-btn" href={mapsLink} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>
          <Navigation size={16} aria-hidden="true" /> Aller chez le client
        </a>
      )}
    </div>
  );
}

// Bouton qui ouvre l'itineraire vers le restaurant dans Google Maps (ou l'appli Maps du telephone)
function RestaurantRoute({ point, name }) {
  if (!point || point.lat == null || point.lng == null) return null;
  const href = `https://www.google.com/maps/dir/?api=1&destination=${Number(point.lat).toFixed(6)},${Number(point.lng).toFixed(6)}&travelmode=driving`;
  return (
    <div className="delivery-point">
      <a className="maps-btn" href={href} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>
        <Navigation size={16} aria-hidden="true" /> Aller au restaurant{name ? ` (${name})` : ''}
      </a>
    </div>
  );
}

export default function DriverScreen() {
  const { state, dispatch, navigate } = useApp();
  const driver = state.driver;

  const [tab, setTab] = useState('dashboard');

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
      await driversAPI.changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwSuccess(true);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPwError(err.response?.data?.error || 'Impossible de changer le mot de passe.');
    } finally {
      setPwSaving(false);
    }
  };
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [incomingPing, setIncomingPing] = useState(null);
  const [countdown, setCountdown] = useState(0);
  const [gpsError, setGpsError] = useState('');
  const [gpsOk, setGpsOk] = useState(false);
  const [posMsg, setPosMsg] = useState('');
  const [captureForm, setCaptureForm] = useState({ buildingType: '', accessDifficulty: '', notes: '' });
  const [captureSent, setCaptureSent] = useState(false);
  const [captureError, setCaptureError] = useState('');

  const watchIdRef = useRef(null);
  useEffect(() => { askNotificationPermission(); }, []);
  const lastSentRef = useRef(0);
  const countdownTimerRef = useRef(null);

  // ── Redirection si pas connecté ─────────────────────────────
  useEffect(() => {
    if (!state.driverToken) navigate('driver_login');
  }, [state.driverToken]);

  // ── Chargement du dashboard ──────────────────────────────────
  const loadDashboard = useCallback(async () => {
    try {
      const { data } = await driversAPI.dashboard();
      setDashboard(data);
      if (data.incomingPing && !incomingPing) {
        setIncomingPing(data.incomingPing);
      }
    } catch {
      // token invalide → déconnecté par l'intercepteur
    } finally {
      setLoading(false);
    }
  }, [incomingPing]);

  useEffect(() => {
    if (!state.driverToken) return;
    loadDashboard();
    const poll = setInterval(loadDashboard, 12000); // filet de sécurité si le socket rate un ping
    return () => clearInterval(poll);
  }, [state.driverToken]);

  // ── Connexion temps réel : réception des pings de commande ──
  useEffect(() => {
    if (!state.driverToken) return;
    const socket = getSocket(state.driverToken);

    const onPing = (payload) => {
      setIncomingPing(payload);
      notifyPhone('Nouvelle course WAYI', `${payload?.restaurantName || payload?.restaurant?.name || 'Un restaurant'} : accepte-la vite, elle expire bientôt.`);
    };
    socket.on('order:ping', onPing);

    // Le restaurant vient de marquer le plat prêt → on rafraîchit tout de suite
    // au lieu d'attendre le polling de secours (jusqu'à 12s de retard sinon).
    const onReady = () => { loadDashboard(); notifyPhone('Commande prête', 'Le restaurant a préparé la commande, tu peux la récupérer.'); };
    socket.on('order:ready_for_pickup', onReady);

    return () => {
      socket.off('order:ping', onPing);
      socket.off('order:ready_for_pickup', onReady);
    };
  }, [state.driverToken]);

  // ── Compte à rebours du ping en cours (n'existe pas pour une commande assignée par l'admin) ──
  useEffect(() => {
    clearInterval(countdownTimerRef.current);
    if (!incomingPing || incomingPing.assignedByAdmin) { setCountdown(0); return; }
    setCountdown(incomingPing.expiresInSec || 20);
    countdownTimerRef.current = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) {
          clearInterval(countdownTimerRef.current);
          setIncomingPing(null); // expiré → transmis au livreur suivant côté serveur
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(countdownTimerRef.current);
  }, [incomingPing]);

  // ── Partage de position GPS quand en ligne ───────────────────
  const startSharingLocation = useCallback(() => {
    if (watchIdRef.current) return;
    // Dans l'appli mobile, le partage continue en arriere-plan (voir lib/gps.js)
    watchIdRef.current = watchPosition(
      ({ latitude, longitude }) => {
        setGpsOk(true); setGpsError('');
        const now = Date.now();
        if (now - lastSentRef.current < 4000) return; // throttle ~4s
        lastSentRef.current = now;
        driversAPI.updateLocation(latitude, longitude).catch(() => {});
      },
      (msg) => { setGpsOk(false); if (watchIdRef.current) { watchIdRef.current(); watchIdRef.current = null; } setGpsError(msg); },
    );
  }, []);

  const stopSharingLocation = useCallback(() => {
    if (watchIdRef.current) {
      watchIdRef.current();
      watchIdRef.current = null;
    }
  }, []);

  useEffect(() => () => stopSharingLocation(), []); // cleanup on unmount

  // Reprend automatiquement le partage GPS si le livreur était déjà en ligne
  // (ex : rechargement de page, reconnexion) - sinon le suivi en direct du client
  // s'interrompt silencieusement sans que personne ne le remarque.
  useEffect(() => {
    const isActive = dashboard?.driver?.status === 'available' || dashboard?.driver?.status === 'busy';
    if (isActive && !watchIdRef.current) {
      startSharingLocation();
    }
  }, [dashboard?.driver?.status, startSharingLocation]);

  // ── Toggle présence en ligne ──────────────────────────────────
  const toggleOnline = async () => {
    const goingOnline = dashboard?.driver?.status !== 'available';
    setTogglingStatus(true);
    setGpsError('');

    if (goingOnline) {
      // Position si le téléphone la donne vite ; sinon le livreur passe en ligne quand même
      // et la partage plus tard (bouton dans la course acceptée).
      let coords = null;
      try { coords = await getPositionOnce(true); } catch { coords = null; }
      try {
        await driversAPI.setStatus('available', coords?.latitude, coords?.longitude);
        if (coords) { setGpsOk(true); startSharingLocation(); }
        else setPosMsg("Tu es en ligne sans position. Quand tu acceptes une course, partage ta position pour que le client te suive.");
        loadDashboard();
      } catch (err) {
        setGpsError(err.response?.data?.error || 'Impossible de passer en ligne pour le moment.');
      } finally {
        setTogglingStatus(false);
      }
    } else {
      try {
        stopSharingLocation();
        await driversAPI.setStatus('offline');
        loadDashboard();
      } finally {
        setTogglingStatus(false);
      }
    }
  };

  // Partage manuel de la position pendant une course
  const shareMyPosition = async () => {
    setPosMsg(''); setGpsError('');
    try {
      const c = await getPositionOnce();
      await driversAPI.updateLocation(c.latitude, c.longitude);
      setGpsOk(true); startSharingLocation();
      setPosMsg('Position partagée : le client te suit en direct.');
    } catch (e) {
      setGpsError(gpsMessage(e) + " Tu peux aussi indiquer où tu es avec les boutons ci-dessous.");
    }
  };
  const setManualPosition = async (where) => {
    const tr = dashboard?.activeDelivery?.tracking;
    const p = where === 'restaurant' ? tr?.restaurant : tr?.delivery;
    if (p?.lat == null) { setGpsError("Ce point n'a pas de coordonnées sur la carte."); return; }
    try {
      await driversAPI.updateLocation(p.lat, p.lng);
      setPosMsg(where === 'restaurant' ? 'Position mise à jour : au restaurant.' : 'Position mise à jour : chez le client.');
    } catch { setGpsError("Impossible d'envoyer ta position pour le moment."); }
  };

  const acceptPing = async () => {
    if (!incomingPing) return;
    try {
      await driversAPI.acceptOrder(incomingPing.orderId);
      setIncomingPing(null);
      loadDashboard();
    } catch (err) {
      setGpsError(err.response?.data?.error || 'Cette commande a déjà été prise');
      setIncomingPing(null);
    }
  };

  const declinePing = async () => {
    if (!incomingPing) return;
    try { await driversAPI.declineOrder(incomingPing.orderId); } catch {}
    setIncomingPing(null);
  };

  const [actionLoading, setActionLoading] = useState(false);
  const pickupOrder = async () => {
    if (!dashboard?.activeDelivery) return;
    setActionLoading(true);
    try {
      await driversAPI.pickupOrder(dashboard.activeDelivery.id);
      loadDashboard();
    } catch (err) {
      setGpsError(err.response?.data?.error || 'Impossible de récupérer cette commande');
    } finally {
      setActionLoading(false);
    }
  };

  const completeOrder = async () => {
    if (!dashboard?.activeDelivery) return;
    setActionLoading(true);
    try {
      await driversAPI.completeOrder(dashboard.activeDelivery.id);
      loadDashboard();
    } catch (err) {
      setGpsError(err.response?.data?.error || 'Impossible de finaliser cette livraison');
    } finally {
      setActionLoading(false);
    }
  };

  const submitCapture = async () => {
    if (!captureForm.buildingType || !dashboard?.activeDelivery) return;
    setCaptureError('');
    try {
      await driversAPI.capture({
        orderId: dashboard.activeDelivery.id,
        userId: dashboard.activeDelivery.userId,
        observations: captureForm,
      });
      setCaptureSent(true);
      setTimeout(() => setCaptureSent(false), 3000);
    } catch (err) {
      setCaptureError(err.response?.data?.error || "Impossible d'envoyer la capture pour le moment.");
    }
  };

  const logout = () => {
    stopSharingLocation();
    disconnectSocket();
    dispatch({ type: 'DRIVER_LOGOUT' });
    navigate('driver_login');
  };

  if (!driver || loading) {
    return (
      <div className="screen" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Spinner size={32} />
      </div>
    );
  }

  const status = dashboard?.driver?.status || 'offline';
  const online = status === 'available' || status === 'busy';
  const d = dashboard?.driver || {};
  const st = dashboard?.stats || {};
  const active = dashboard?.activeDelivery;
  const money = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} FCFA`;
  const initials = (d.name || driver?.name || 'L').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const step = active ? (active.status === 'on_the_way' ? 2 : active.status === 'ready' ? 1 : 0) : 0;
  const vehicle = { moto: 'Moto', velo: 'Vélo', voiture: 'Voiture', tricycle: 'Tricycle' }[d.vehicle?.type] || d.vehicle?.type || '';

  return (
    <div className="screen dv">
      <div className="dv-scroll">
        <header className={`dv-hero${online ? '' : ' off'}`}>
          <StatusBar />
          <div className="dv-hero-top">
            <span className="dv-avatar">{initials}</span>
            <div className="dv-hero-id">
              <small>{status === 'busy' ? 'En course' : online ? 'En ligne' : 'Hors ligne'}</small>
              <b>{d.name || driver?.name}</b>
              <span>{[vehicle, d.vehicle?.plate].filter(Boolean).join(' · ')}</span>
            </div>
            <span className="dv-rating"><Star size={14} fill="currentColor" aria-hidden="true" /> {Number(st.rating || d.rating || 5).toFixed(1)}</span>
          </div>

          <button className={`dv-switch${online ? ' on' : ''}`} onClick={toggleOnline} disabled={togglingStatus || status === 'busy' || d.suspended}>
            <span className="dv-switch-ico">{togglingStatus ? <Spinner size={18} color={online ? '#1E9E5A' : '#fff'} /> : <Power size={20} aria-hidden="true" />}</span>
            <span className="dv-switch-txt">
              <b>{status === 'busy' ? 'En course' : online ? 'Tu es en ligne' : 'Passer en ligne'}</b>
              <small>{status === 'busy' ? 'Termine la course pour te mettre hors ligne' : online ? (gpsOk ? 'Ta position est partagée. Touche pour passer hors ligne' : 'Touche pour passer hors ligne') : 'Touche pour recevoir les courses'}</small>
            </span>
            {online && <i className="dv-live" />}
          </button>

          <div className="dv-hero-stats">
            <div className="hl"><small><Coins size={14} aria-hidden="true" /> Gains aujourd'hui</small><b>{money(st.todayEarnings)}</b></div>
            <div><small><Route size={14} aria-hidden="true" /> Courses</small><b>{st.todayDeliveries ?? 0}</b></div>
          </div>
        </header>

        <div className="dv-body">
          {d.suspended && (
            <div className="dv-note warn">{d.pendingApproval
              ? "Ton compte est en attente de validation par l'équipe WAYI. Tu pourras passer en ligne dès qu'il sera activé."
              : "Ton compte est suspendu par l'administration. Contacte le support WAYI."}</div>
          )}
          {gpsError && <div className="dv-note warn">{gpsError}</div>}
          {posMsg && !gpsError && <div className="dv-note ok">{posMsg}</div>}
          <PushBanner token={state.driverToken} what="nouvelle course" />

          {tab === 'dashboard' && (
            <>
              {dashboard && !dashboard.driver?.momo && <MomoCard required onSaved={() => loadDashboard()} />}
              {active ? (
                <section className="dv-card dv-active">
                  <div className="dv-progress">{[0, 1, 2].map(i => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
                  <div className="dv-progress-lbl"><span className={step >= 0 ? 'on' : ''}>En cuisine</span><span className={step >= 1 ? 'on' : ''}>À récupérer</span><span className={step >= 2 ? 'on' : ''}>Chez le client</span></div>
                  <h2>{active.status === 'on_the_way' ? 'En route vers le client' : active.status === 'ready' ? 'Commande prête : va la récupérer' : 'Le restaurant prépare la commande'}</h2>
                  <div className="dv-steps">
                    <div><span className="ico dark"><Store size={16} aria-hidden="true" /></span><p><small>Récupération</small><b>{active.restaurantName}</b></p></div>
                    <div><span className="ico"><MapPin size={16} aria-hidden="true" /></span><p><small>Livraison</small><b>{active.address}</b></p></div>
                  </div>
                  {active.status !== 'on_the_way' && <RestaurantRoute point={active.tracking?.restaurant} name={active.restaurantName} />}
                  <DeliveryPoint landmark={active.landmark} mapsLink={active.mapsLink} />
                  {!gpsOk && (
                    <div className="dv-share">
                      <p><b>Partage ta position</b><small>Le client et le restaurant te suivent en direct sur la carte.</small></p>
                      <button className="dv-btn" onClick={shareMyPosition}><MapPin size={18} aria-hidden="true" /> Partager ma position</button>
                      <div className="dv-share-alt">
                        <button onClick={() => setManualPosition('restaurant')}><Store size={16} aria-hidden="true" /> Je suis au restaurant</button>
                        <button onClick={() => setManualPosition('client')}><MapPin size={16} aria-hidden="true" /> Je suis chez le client</button>
                      </div>
                    </div>
                  )}
                  {(active.items || []).length > 0 && (
                    <div className="dv-items">{active.items.map((it, i) => <span key={i}><em>{it.qty}×</em> {it.name}</span>)}</div>
                  )}
                  {active.paymentMethod === 'cash'
                    ? <div className="dv-note">Paiement en espèces : encaisse <b>{money(active.total)}</b> à la livraison.</div>
                    : <div className="dv-note ok">Déjà payé en ligne. Rien à encaisser.</div>}
                  {['pending', 'confirmed', 'preparing'].includes(active.status) && <button className="dv-btn" disabled>En attente du restaurant</button>}
                  {active.status === 'ready' && <button className="dv-btn" onClick={pickupOrder} disabled={actionLoading}>{actionLoading ? <Spinner size={18} color="#fff" /> : <><Check size={18} aria-hidden="true" /> J'ai récupéré la commande</>}</button>}
                  {active.status === 'on_the_way' && <button className="dv-btn green" onClick={completeOrder} disabled={actionLoading}>{actionLoading ? <Spinner size={18} color="#fff" /> : <><Check size={18} aria-hidden="true" /> Commande livrée</>}</button>}
                </section>
              ) : (
                <section className="dv-card dv-wait">
                  <span className={`dv-wait-ico${online ? ' on' : ''}`}>{online ? <Spinner size={22} /> : <Power size={22} aria-hidden="true" />}</span>
                  <div>
                    <b>{online ? "En attente d'une course" : 'Tu es hors ligne'}</b>
                    <p>{online ? "Garde cette page ouverte : une alerte s'affiche dès qu'une course arrive." : 'Passe en ligne pour recevoir les courses des restaurants proches.'}</p>
                  </div>
                </section>
              )}

              <h3 className="dv-h3">Mes gains</h3>
              <div className="dv-stats">
                <div><span className="ico green"><Wallet size={18} aria-hidden="true" /></span><p><b>{money(st.monthlyEarnings)}</b><small>Ce mois</small></p></div>
                <div><span className="ico violet"><Trophy size={18} aria-hidden="true" /></span><p><b>{st.totalDeliveries ?? 0}</b><small>Courses au total</small></p></div>
              </div>
              {dashboard?.compte && (
                <button className="dv-card dv-compte-mini" onClick={() => setTab('account')}>
                  <span className="ico violet"><Coins size={18} aria-hidden="true" /></span>
                  <p><b>{dashboard.compte.balance > 0 ? `WAYI te doit ${money(dashboard.compte.balance)}` : dashboard.compte.balance < 0 ? `Tu dois ${money(-dashboard.compte.balance)} à WAYI` : 'Compte WAYI à jour'}</b><small>Voir l'historique de mon compte</small></p>
                </button>
              )}

              <h3 className="dv-h3">Dernières livraisons {(dashboard?.recentDeliveries || []).length > 0 && <em>{dashboard.recentDeliveries.length}</em>}</h3>
              {(dashboard?.recentDeliveries || []).length === 0 ? (
                <div className="dv-card dv-empty"><Bike size={20} aria-hidden="true" /> Tes courses terminées apparaîtront ici, avec ce que tu as gagné.</div>
              ) : (
                <div className="dv-card dv-list">
                  {dashboard.recentDeliveries.map(r => (
                    <div key={r.id} className="dv-row">
                      <span className="ico green"><Check size={17} aria-hidden="true" /></span>
                      <p><b>{r.restaurantName}</b><small>{r.deliveredAt ? new Date(r.deliveredAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : r.id}</small></p>
                      <strong>+{money(gain(r.deliveryFee))}</strong>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'capture' && (
            <section className="dv-card dv-capture">
              <div className="dv-card-head"><span className="ico"><ClipboardList size={18} aria-hidden="true" /></span><div><b>Capture terrain</b><small>{active ? 'Quelques infos sur cette adresse aident les prochains livreurs.' : "Disponible pendant une livraison en cours."}</small></div></div>
              {CAPTURE_FIELDS.map(field => (
                <div key={field.key} className="dv-field">
                  <label>{field.label}</label>
                  <div className="dv-chips">
                    {field.options.map(opt => (
                      <button key={opt} className={captureForm[field.key] === opt ? 'on' : ''} onClick={() => setCaptureForm(f => ({ ...f, [field.key]: opt }))}>{CAPTURE_LABELS[opt] || opt}</button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="dv-field">
                <label>Notes (facultatif)</label>
                <textarea value={captureForm.notes} onChange={e => setCaptureForm(f => ({ ...f, notes: e.target.value }))} placeholder="Ex : résidence sécurisée, appeler avant, gardien à l'entrée" rows={3} />
              </div>
              {captureSent
                ? <div className="dv-note ok">Capture envoyée, merci !</div>
                : <button className="dv-btn" onClick={submitCapture} disabled={!captureForm.buildingType || !active}>Envoyer la capture</button>}
              {captureError && <div className="dv-note warn">{captureError}</div>}
            </section>
          )}

          {tab === 'account' && (
            <>
              <ComptePanel refreshKey={st.totalDeliveries} />
              <MomoCard momo={dashboard?.driver?.momo} onSaved={() => loadDashboard()} />
              <section className="dv-card dv-capture">
                <div className="dv-card-head"><span className="ico blue"><Lock size={18} aria-hidden="true" /></span><div><b>Changer mon mot de passe</b><small>6 caractères minimum</small></div></div>
                <input placeholder="Mot de passe actuel" type="password" autoComplete="current-password" value={pwForm.currentPassword} onChange={e => setPwForm(f => ({ ...f, currentPassword: e.target.value }))} />
                <input placeholder="Nouveau mot de passe" type="password" autoComplete="new-password" value={pwForm.newPassword} onChange={e => setPwForm(f => ({ ...f, newPassword: e.target.value }))} />
                <input placeholder="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" value={pwForm.confirmPassword} onChange={e => setPwForm(f => ({ ...f, confirmPassword: e.target.value }))} />
                {pwError && <div className="dv-note warn">{pwError}</div>}
                {pwSuccess && <div className="dv-note ok">Mot de passe mis à jour.</div>}
                <button className="dv-btn" onClick={submitPasswordChange} disabled={pwSaving}>{pwSaving ? <Spinner size={18} color="#fff" /> : 'Mettre à jour'}</button>
              </section>
              <button className="dv-card dv-logout" onClick={logout}><span className="ico red"><LogOut size={18} aria-hidden="true" /></span> Se déconnecter</button>
            </>
          )}
        </div>
      </div>

      <nav className="dv-nav">
        {[['dashboard', 'Accueil', Home], ['capture', 'Terrain', ClipboardList], ['account', 'Compte', User]].map(([k, label, Icon]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><span><Icon size={21} aria-hidden="true" /></span>{label}</button>
        ))}
      </nav>

      {/* Nouvelle course : à accepter ou refuser */}
      {incomingPing && (
        <div className="dv-ping-bg">
          <div className="dv-ping">
            <div className="dv-ping-top">
              <span className="dv-ping-tag">{incomingPing.assignedByAdmin ? 'Course assignée par WAYI' : 'Nouvelle course'}</span>
              {!incomingPing.assignedByAdmin && (
                <span className="dv-timer" style={{ '--p': `${Math.max(0, Math.min(1, countdown / (incomingPing.expiresInSec || 20))) * 360}deg` }}><b>{countdown}</b></span>
              )}
            </div>
            <small className="dv-ping-lbl">Tu gagnes</small>
            <div className="dv-ping-earn">{money(incomingPing.estimatedEarnings)}</div>
            <div className="dv-steps light">
              <div><span className="ico dark"><Store size={16} aria-hidden="true" /></span><p><small>Récupération</small><b>{incomingPing.restaurantName}</b></p></div>
              <div><span className="ico"><MapPin size={16} aria-hidden="true" /></span><p><small>Livraison</small><b>{incomingPing.address}</b></p></div>
            </div>
            <RestaurantRoute point={incomingPing.restaurantPoint} name={incomingPing.restaurantName} />
            <DeliveryPoint landmark={incomingPing.landmark} mapsLink={incomingPing.mapsLink} />
            {incomingPing.readyAtLabel && (
              <div className="dv-ready">
                <Timer size={20} aria-hidden="true" />
                <p><b>Plat prêt vers {incomingPing.readyAtLabel} · trajet {incomingPing.travelMinutes} min</b>
                  <small>{incomingPing.departInMinutes > 0 ? `Pars vers ${incomingPing.departAtLabel} (dans ${incomingPing.departInMinutes} min) pour arriver pile à l'heure` : 'Pars tout de suite pour arriver à temps'}</small></p>
              </div>
            )}
            {(incomingPing.items || []).length > 0 && <div className="dv-items dark">{incomingPing.items.map((it, i) => <span key={i}><em>{it.qty}×</em> {it.name}</span>)}</div>}
            {incomingPing.assignedByAdmin ? (
              <button className="dv-btn" onClick={() => { setIncomingPing(null); loadDashboard(); }}>Compris, je m'en occupe</button>
            ) : (
              <div className="dv-ping-acts">
                <button className="dv-btn ghost" onClick={declinePing}>Refuser</button>
                <button className="dv-btn" onClick={acceptPing}><Check size={18} aria-hidden="true" /> Accepter la course</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
