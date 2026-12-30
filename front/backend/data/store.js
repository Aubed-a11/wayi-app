// ============================================================
// WAYI — Data Store
// Menu du jour multi-restaurants : Petit-déj · Déjeuner · Dîner
// Chaque plat appartient à UN restaurant partenaire labellisé
// ============================================================
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const { getPool, loadAppState, saveAppState } = require('../services/database/postgres');

// Mot de passe démo commun, haché au démarrage (jamais stocké en clair)
const DEMO_PASSWORD_HASH = bcrypt.hashSync('wayi2026', 10);

const PLATFORM_CONFIG = {
  commissionRate: 0.15,
  // Livraison au kilometre de ROUTE (vol d'oiseau x roadFactor) x prix du km.
  // Reference terrain : Midedji (Vedoko) -> CEG Houeyiho = 2,8 km de route = 1 000 FCFA,
  // soit environ 360 FCFA le km. Jamais moins de 1 000 FCFA. Arrondi aux 50 FCFA superieurs.
  deliveryBasePrice: 0,
  deliveryPerKm: 360,
  deliveryMinKm: 0,
  deliveryMinFee: 1000,
  // Au-dela, l'adresse est hors zone : on refuse au lieu de facturer des frais absurdes
  maxDeliveryKm: 20,
  driverShare: 0.80,
  // Recherche de livreur : uniquement ceux a moins de X minutes du restaurant,
  // en visant une arrivee au moment ou le plat est pret.
  driverMaxMinutes: Number(process.env.DRIVER_MAX_MINUTES) || 25,
  driverSpeedKmh: 22,      // vitesse moyenne d'une moto en ville
  roadFactor: 1.35,        // la route est plus longue que la ligne droite
  // Formules du contrat de partenariat restaurant (article 4)
  subscriptionPlans: {
    ahovi:  { price: 5000,  label: 'Ahovi',  maxDishes: 5,  priority: 1, priorityLabel: 'standard',      durationMonths: 6, badge: null },
    ahossi: { price: 10750, label: 'Ahossi', maxDishes: 15, priority: 2, priorityLabel: 'intermédiaire', durationMonths: 3, badge: 'star' },
    aholou: { price: 20000, label: 'Aholou', maxDishes: 20, priority: 3, priorityLabel: 'maximale',      durationMonths: 3, badge: 'flame' },
  },
  // Abonnements clients : livraison gratuite pendant la durée de l'abonnement.
  clientSubscriptionPlans: {
    weekly:  { price: 1500, label: 'Hebdomadaire', durationDays: 7,  benefit: 'Livraison gratuite pendant 7 jours' },
    monthly: { price: 5000, label: 'Mensuel',      durationDays: 30, benefit: 'Livraison gratuite pendant 30 jours' },
  },
};

// ─── PÉRIODES DE REPAS ─────────────────────────────────────────
const PERIODS = [
  { id: 'petit_dejeuner', label: 'Petit-déjeuner', icon: 'sunrise', hours: '6h - 10h' },
  { id: 'dejeuner',       label: 'Déjeuner',        icon: 'sun', hours: '12h - 15h' },
  { id: 'gouter',         label: 'Goûter',          icon: 'cookie', hours: '15h - 18h' },
  { id: 'diner',          label: 'Dîner',           icon: 'moon', hours: '19h - 22h' },
];

// ─── CATÉGORIES ─────────────────────────────────────────────────
const CATEGORIES = [
  { id: 'plats_locaux', label: 'Plats locaux', icon: 'soup' },
  { id: 'healthy',      label: 'Healthy',       icon: 'salad' },
  { id: 'burgers',      label: 'Fast-food',       icon: 'sandwich' },
  { id: 'grillades',    label: 'Grillades',     icon: 'flame' },
  { id: 'boissons',     label: 'Boissons',      icon: 'cup-soda' },
];

// Heure du Benin (UTC+1), quel que soit le fuseau du serveur (le VPS est souvent en UTC)
function beninHour() {
  const h = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Porto-Novo', hour: '2-digit', hour12: false }).format(new Date());
  return parseInt(h, 10) % 24;
}

function currentPeriod() {
  const h = beninHour();
  if (h < 11) return 'petit_dejeuner';
  if (h < 15) return 'dejeuner';
  if (h < 18) return 'gouter';
  return 'diner';
}

// ─── RESTAURANTS PARTENAIRES (labellisés) ─────────────────────
// Plateforme prête pour de vrais tests : plus de restaurants fictifs — chaque
// restaurant est désormais ajouté via la création de compte (voir POST
// /api/admin/merchants), qui crée à la fois le restaurant et son compte de connexion.
const restaurants = [];

// ─── GOÛTS (étiquette affichée sur la photo du plat) ───────────
const TASTES = [
  { id: 'sale',   label: 'Salé' },
  { id: 'sucre',  label: 'Sucré' },
  { id: 'epice',  label: 'Épicé' },
  { id: 'umami',  label: 'Umami' },
  { id: 'frais',  label: 'Frais' },
  { id: 'doux',   label: 'Doux' },
];

// ─── PLATS (menu du jour, organisé par période + catégorie) ────
// image : URL fournie par le restaurant/l'admin (null = repli sur l'icône)
const dishes = [];

// ─── LABELS WAYI (petit label affiché sur chaque plat) ────────
const DISH_LABELS = [
  { id: 'terroir',  label: 'Terroir' },
  { id: 'braise',   label: 'Braise' },
  { id: 'ocean',    label: 'Océan' },
  { id: 'fraicheur', label: 'Fraîcheur' },
  { id: 'gourmand', label: 'Gourmand' },
];

// Le menu de démonstration n'est semé qu'une seule fois (drapeau persisté),
// pour ne pas réapparaître si l'équipe supprime les restaurants de démo.
let demoSeeded = false;
// Restaurants partenaires deja inseres une fois (ne reviennent pas s'ils sont supprimes depuis l'admin)
const partnersSeeded = [];
// Nettoyages ponctuels deja appliques (chacun ne s'execute qu'une fois)
const cleanupsDone = [];

// Statut choisi par le restaurant dans son espace (Ouvert / Fermé). Sans choix : ouvert.
function isRestaurantOpen(r) { return !!r && r.isOpen !== false; }
function enrichDish(dish) {
  const r = restaurants.find(x => x.id === dish.restaurantId);
  return {
    ...dish,
    restaurant: r ? { id: r.id, name: r.name, icon: r.icon, logo: r.logo, logoOverlay: r.logoOverlay || null, tagline: r.tagline, rating: r.rating, verified: r.verified, demo: !!r.demo, prepTime: r.prepTime, isOpen: isRestaurantOpen(r) } : null,
  };
}

// ─── ROTATION HEBDOMADAIRE ─────────────────────────────────────
// Un restaurant avec r.weeklyDishes = N ne montre que N plats par semaine :
// la semaine change chaque lundi a 00:00 (heure du Benin) et on passe aux N
// plats suivants de sa carte, en boucle.
const WEEK_MS = 7 * 24 * 3600 * 1000;
const ROTATION_REF = Date.UTC(2026, 10, 22, 23, 0, 0); // lundi 23/11/2026 00:00 heure du Benin
function weekIndex(at = Date.now()) { return Math.floor((at - ROTATION_REF) / WEEK_MS); }
function weekBounds(idx = weekIndex()) {
  const start = new Date(ROTATION_REF + idx * WEEK_MS);
  return { start: start.toISOString(), end: new Date(start.getTime() + WEEK_MS).toISOString() };
}
function rotationFor(restaurant, idx = weekIndex()) {
  const all = dishes.filter(d => d.restaurantId === restaurant.id && d.available !== false);
  // Ordre de passage choisi pour le restaurant (sinon l'ordre d'ajout des plats)
  const order = restaurant.rotationOrder || [];
  if (order.length) {
    const pos = (d) => { const i = order.indexOf(d.id); return i < 0 ? order.length : i; };
    all.sort((a, b) => pos(a) - pos(b));
  }
  // Selection imposee pour une semaine donnee (ex. nouveaux plats mis en avant)
  const picks = restaurant.weekPicks && restaurant.weekPicks[idx];
  if (Array.isArray(picks) && picks.length) {
    const set = new Set(picks.filter(id => all.some(d => d.id === id)));
    if (set.size) return set;
  }
  // Quota par moment de la journee : chaque moment tourne sur ses propres plats
  if (restaurant.rotationQuota) return periodRotation(all, restaurant.rotationQuota, idx);
  const n = Number(restaurant.weeklyDishes) || 0;
  if (!n || all.length <= n) return new Set(all.map(d => d.id));
  if (restaurant.rotationBalanced) return balancedRotation(all, n, idx);
  const start = ((idx * n) % all.length + all.length) % all.length;
  const ids = new Set();
  for (let k = 0; k < n; k++) ids.add(all[(start + k) % all.length].id);
  return ids;
}
function periodRotation(all, quota, idx) {
  const ids = new Set();
  for (const [period, q0] of Object.entries(quota)) {
    const g = all.filter(d => d.period === period);
    const q = Math.min(Number(q0) || 0, g.length);
    if (!q) continue;
    const start = ((idx * q) % g.length + g.length) % g.length;
    for (let k = 0; k < q; k++) ids.add(g[(start + k) % g.length].id);
  }
  return ids;
}
// Rotation equilibree : chaque rubrique (plats, grillades, douceurs, boissons...) garde
// au moins un plat en ligne chaque semaine ; le reste est reparti selon la taille des rubriques.
// Chaque rubrique tourne sur elle-meme, semaine apres semaine.
function rotationGroup(d) { return d.category === 'boissons' ? 'boissons' : d.taste === 'sucre' ? 'douceurs' : (d.category || 'plats_locaux'); }
function balancedRotation(all, n, idx) {
  const groups = new Map();
  for (const d of all) { const g = rotationGroup(d); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(d); }
  const list = [...groups.values()];
  const quota = list.map(() => 1);
  let left = Math.max(0, n - list.length);
  while (left > 0) {
    // une place de plus pour la rubrique la moins servie par rapport a sa taille
    let best = -1, bestScore = Infinity;
    list.forEach((g, i) => { if (quota[i] < g.length) { const sc = quota[i] / g.length; if (sc < bestScore) { bestScore = sc; best = i; } } });
    if (best < 0) break;
    quota[best]++; left--;
  }
  const ids = new Set();
  list.forEach((g, i) => {
    const q = Math.min(quota[i], g.length);
    const start = ((idx * q) % g.length + g.length) % g.length;
    for (let k = 0; k < q; k++) ids.add(g[(start + k) % g.length].id);
  });
  return ids;
}
// Plat visible par les clients cette semaine ?
function isDishOnline(dish, at = Date.now()) {
  const r = restaurants.find(x => x.id === dish.restaurantId);
  if (!r || !r.weeklyDishes) return true;
  return rotationFor(r, weekIndex(at)).has(dish.id);
}

function getMenu({ period, category, search } = {}) {
  // Un plat marque available: false (ex. en attente de sa photo) n'est jamais montre aux clients
  let result = dishes.filter(d => d.available !== false && isDishOnline(d));
  if (period) result = result.filter(d => d.period === period);
  if (category) result = result.filter(d => d.category === category);
  if (search) {
    const q = search.toLowerCase();
    result = result.filter(d =>
      d.name.toLowerCase().includes(q) ||
      restaurants.find(r => r.id === d.restaurantId)?.name.toLowerCase().includes(q)
    );
  }
  // Les restaurants a la plus grande formule passent en premier (Aholou, puis Ahossi, puis Ahovi)
  const prio = (d) => restaurants.find(r => r.id === d.restaurantId)?.priorityScore ?? 50;
  result = result.slice().sort((a, b) => prio(b) - prio(a));

  // Signaux de popularité : nombre de fois commandé et nombre de mises en favori,
  // calculés une seule fois sur l'ensemble des commandes/utilisateurs (pas seulement
  // les plats filtrés ci-dessus), pour que le classement reste cohérent quel que soit
  // le filtre actif à l'écran.
  const orderCounts = {};
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    for (const item of o.items || []) orderCounts[item.dishId] = (orderCounts[item.dishId] || 0) + (item.qty || 1);
  }
  const favoriteCounts = {};
  for (const u of users) for (const id of u.favoriteDishes || []) favoriteCounts[id] = (favoriteCounts[id] || 0) + 1;

  const TOP_N = 5;
  const popularIds = new Set(
    Object.entries(orderCounts).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, TOP_N).map(([id]) => id)
  );
  const lovedIds = new Set(
    Object.entries(favoriteCounts).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, TOP_N).map(([id]) => id)
  );

  return result.map(d => ({ ...enrichDish(d), isPopular: popularIds.has(d.id), isLoved: lovedIds.has(d.id) }));
}

function getDishById(id) { return dishes.find(d => d.id === id); }
function getRestaurantById(id) { return restaurants.find(r => r.id === id); }
function getDishesByRestaurant(id) { return dishes.filter(d => d.restaurantId === id).map(enrichDish); }

// ─── USERS (clients) ────────────────────────────────────────────
// Plus de compte client de demonstration : chaque client s'inscrit dans l'appli.
const users = [];

// ─── DRIVERS ──────────────────────────────────────────────────
// Plus de livreur de demonstration : les livreurs s'inscrivent et sont valides par l'admin.
const drivers = [];

// ─── SUPER ADMIN (gère le menu du jour, les restaurants, le backoffice) ──
const admins = [
  {
    id: 'ad1', role: 'admin', name: 'Super Admin WAYI',
    phone: '+229 90 00 00 00', email: 'admin@wayi.bj', password: DEMO_PASSWORD_HASH,
  },
];

// ─── MERCHANTS (restaurateurs partenaires) ─────────────────────
// Plateforme prête pour de vrais tests : plus de compte restaurant fictif —
// chaque restaurant crée son compte via POST /api/admin/merchants.
const merchants = [];

// ─── REVIEWS ──────────────────────────────────────────────────
const reviews = [];

// Journal des appels du module Telemarketing (un enregistrement par appel passé par l'équipe WAYI).
const callLogs = [];

// ─── ORDERS ───────────────────────────────────────────────────
const orders = [];
const receipts = []; // { receiptId, orderId, ... } généré automatiquement au paiement/livraison

function generateReceipt(order) {
  const existing = receipts.find(r => r.orderId === order.id);
  if (existing) return existing;

  const commission = Math.round(order.subtotal * PLATFORM_CONFIG.commissionRate);
  const restaurantPayout = order.subtotal - commission;
  const driverPayout = Math.round((order.deliveryFee || 0) * PLATFORM_CONFIG.driverShare);

  const receipt = {
    receiptId: `REC-${order.id}`,
    orderId: order.id,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    items: order.items,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    commission,
    restaurantPayout,
    driverPayout,
    paymentMethod: order.paymentMethod,
    paymentTransactionId: order.paymentTransactionId || null,
    driverName: order.driver?.name || null,
    issuedAt: new Date().toISOString(),
  };
  receipts.push(receipt);
  return receipt;
}
function getReceiptByOrderId(orderId) { return receipts.find(r => r.orderId === orderId); }

const STATUS_LABELS = { confirmed: 'Commande confirmée', preparing: 'En préparation', on_the_way: 'Livreur en route', delivered: 'Livré !', cancelled: 'Commande annulée' };
function setOrderStatus(orderId, status) {
  const order = orders.find(o => o.id === orderId);
  if (!order) return null;
  order.status = status;
  order.statusHistory.push({ status, label: STATUS_LABELS[status] || status, time: new Date().toISOString() });
  if (status === 'delivered') order.deliveredAt = new Date().toISOString();
  return order;
}

// ─── Temps de livraison & benchmark des livreurs ────────────────
// Seuils utilisés pour repérer un livreur sous-performant, appliqués
// uniquement s'il a un minimum de courses (sinon pas assez de signal).
const PERFORMANCE_BENCHMARKS = {
  minDeliveriesForBenchmark: 3,
  maxAvgDeliveryTimeRatio: 1.25, // 25% plus lent que la moyenne globale = alerte
  minRating: 4.3,
  minCompletionRate: 90,
};

function deliveryMinutes(order) {
  if (!order.deliveredAt || !order.createdAt) return null;
  return (new Date(order.deliveredAt) - new Date(order.createdAt)) / 60000;
}

function getGlobalAvgDeliveryMinutes() {
  const times = orders.filter(o => o.status === 'delivered').map(deliveryMinutes).filter(t => t !== null);
  if (!times.length) return null;
  return times.reduce((s, t) => s + t, 0) / times.length;
}

function getDriverPerformance() {
  const globalAvg = getGlobalAvgDeliveryMinutes();

  return drivers.map(d => {
    const deliveredOrders = orders.filter(o => o.driver?.id === d.id && o.status === 'delivered');
    const times = deliveredOrders.map(deliveryMinutes).filter(t => t !== null);
    const avgDeliveryMinutes = times.length ? times.reduce((s, t) => s + t, 0) / times.length : null;
    const hasEnoughData = deliveredOrders.length >= PERFORMANCE_BENCHMARKS.minDeliveriesForBenchmark;

    const flags = [];
    if (hasEnoughData && globalAvg && avgDeliveryMinutes > globalAvg * PERFORMANCE_BENCHMARKS.maxAvgDeliveryTimeRatio) {
      flags.push('livraisons lentes');
    }
    if (d.stats.rating < PERFORMANCE_BENCHMARKS.minRating) flags.push('note faible');
    if (d.stats.completionRate < PERFORMANCE_BENCHMARKS.minCompletionRate) flags.push('taux de complétion faible');

    return {
      id: d.id, name: d.name, avatar: d.avatar, vehicle: d.vehicle, status: d.status, suspended: !!d.suspended, pendingApproval: !!d.pendingApproval, phone: d.phone, zone: d.zone,
      rating: d.stats.rating, completionRate: d.stats.completionRate, totalDeliveries: d.stats.totalDeliveries,
      deliveriesInPeriod: deliveredOrders.length,
      avgDeliveryMinutes: avgDeliveryMinutes !== null ? Math.round(avgDeliveryMinutes) : null,
      hasEnoughData,
      underperforming: flags.length > 0,
      flags,
    };
  });
}

// Met à jour une moyenne pondérée (restaurant ou livreur) avec une nouvelle note
function addRating(entity, newRating) {
  if (!entity) return;
  const count = entity.ratingCount || 0;
  const currentAvg = entity.rating || 0;
  const total = currentAvg * count + newRating;
  entity.ratingCount = count + 1;
  entity.rating = Math.round((total / entity.ratingCount) * 10) / 10;
}

function getUserById(id) { return users.find(u => u.id === id); }

// ─── Vérification e-mail à l'inscription (code OTP) ────────────
// Stocké en mémoire, avec expiration courte — pas un compte tant que non vérifié
const pendingRegistrations = new Map(); // email → { code, data, expiresAt, attempts }

function createPendingRegistration(email, data) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  pendingRegistrations.set(email, { code, data, expiresAt: Date.now() + 10 * 60 * 1000, attempts: 0 });
  return code;
}
function getPendingRegistration(email) { return pendingRegistrations.get(email); }
function deletePendingRegistration(email) { pendingRegistrations.delete(email); }
function getOrdersByUser(userId) { return orders.filter(o => o.userId === userId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); }
function addOrder(order) { orders.push(order); return order; }
function updateOrder(id, patch) {
  const o = orders.find(x => x.id === id);
  if (!o) return null;
  Object.assign(o, patch);
  return o;
}

function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function calcDistance(lat1, lng1, lat2, lng2) { return haversine(lat1, lng1, lat2, lng2); }
function calcDeliveryFee(distKm) {
  const straight = Math.max(Number(distKm) || 0, PLATFORM_CONFIG.deliveryMinKm || 0);
  const roadKm = straight * PLATFORM_CONFIG.roadFactor;
  const raw = (PLATFORM_CONFIG.deliveryBasePrice || 0) + roadKm * PLATFORM_CONFIG.deliveryPerKm;
  return Math.max(PLATFORM_CONFIG.deliveryMinFee || 0, Math.ceil(raw / 50) * 50);
}
// Distance la plus grande entre le point de livraison et les restaurants de la commande
function outOfZone(distKm) { return Number.isFinite(distKm) && distKm > PLATFORM_CONFIG.maxDeliveryKm; }
function outOfZoneMessage(distKm) {
  return `Ce point de livraison est à ${Math.round(distKm)} km du restaurant. WAYI livre pour l'instant Cotonou, Calavi et leurs environs (${PLATFORM_CONFIG.maxDeliveryKm} km maximum). Touche la carte à l'endroit où tu veux être livré au Bénin.`;
}
function findNearestDriver(lat, lng) {
  const available = drivers.filter(d => d.status === 'available' && !d.suspended);
  if (!available.length) return drivers[0];
  return available.reduce((closest, d) => {
    const dist = calcDistance(lat, lng, d.location.lat, d.location.lng);
    return !closest || dist < closest.dist ? { d, dist } : closest;
  }, null)?.d || available[0];
}
// Temps de trajet estime (minutes) pour une distance a vol d'oiseau en km
function travelMinutes(km) {
  return Math.max(1, Math.ceil((km * PLATFORM_CONFIG.roadFactor) / PLATFORM_CONFIG.driverSpeedKmh * 60));
}
// Livreurs disponibles a moins de maxMinutes du point, avec leur temps de trajet

// Comptes de test : position fixe près de Cotonou, quelle que soit la position envoyée
// par le téléphone (test depuis l'étranger). Clé : prénom sans accents, en minuscules.
const TEST_FIXED_LOCATIONS = { houefa: { lat: 6.3712, lng: 2.3965 } };
function fixedLocationFor(d) {
  const k = String(d?.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().split(/\s+/)[0];
  return TEST_FIXED_LOCATIONS[k] || null;
}
function applyFixedLocation(d) {
  const f = fixedLocationFor(d);
  if (f && d) d.location = { lat: f.lat, lng: f.lng, updatedAt: new Date().toISOString() };
  return !!f;
}
function driversWithin(lat, lng, maxMinutes = PLATFORM_CONFIG.driverMaxMinutes) {
  return drivers
    .filter(d => d.status === 'available' && !d.suspended && !d.pendingApproval)
    .map(d => {
      applyFixedLocation(d);
      // Livreur en ligne sans position GPS (téléphone qui refuse la localisation) : il reste proposé,
      // après ceux dont on connaît la position, avec un trajet estimé au maximum.
      if (!d.location?.updatedAt || d.location.lat == null) return { driver: d, km: null, minutes: maxMinutes, noGps: true };
      const km = calcDistance(lat, lng, d.location.lat, d.location.lng); return { driver: d, km, minutes: travelMinutes(km) };
    })
    .filter(x => x.minutes <= maxMinutes);
}
function findNearbyDrivers(lat, lng, { limit = 5, maxKm = 8 } = {}) {
  return drivers
    .filter(d => d.status === 'available' && !d.suspended)
    .map(d => ({ driver: d, dist: calcDistance(lat, lng, d.location.lat, d.location.lng) }))
    .filter(x => x.dist <= maxKm)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit)
    .map(x => x.driver);
}
function enrichUserProfile(userId, data) {
  const u = getUserById(userId);
  if (!u) return null;
  u.clientProfile = { ...(u.clientProfile || {}), ...data };
  return u.clientProfile;
}

// ─── Gestion Backoffice (Super Admin) ──────────────────────────
function addRestaurant(data) {
  const restaurant = {
    id: uuidv4(),
    name: data.name,
    icon: data.icon || 'utensils',
    logo: data.logo || null,
    tagline: data.tagline || '',
    rating: data.rating ?? 4.5,
    verified: data.verified ?? true,
    priorityScore: data.priorityScore ?? 50,
    zone: data.zone || '',
    lat: data.lat,
    lng: data.lng,
    prepTime: data.prepTime || '20-30',
    momoMtn: data.momoMtn || null,   // numéro MTN MoMo sur lequel le restaurant encaisse
    momoMoov: data.momoMoov || null, // numéro Moov Money sur lequel le restaurant encaisse
  };
  restaurants.push(restaurant);
  return restaurant;
}
function updateRestaurant(id, patch) {
  const r = getRestaurantById(id);
  if (!r) return null;
  Object.assign(r, patch);
  return r;
}
function deleteRestaurant(id) {
  const idx = restaurants.findIndex(r => r.id === id);
  if (idx === -1) return false;
  restaurants.splice(idx, 1);
  // Retire aussi les plats de ce restaurant du menu du jour
  for (let i = dishes.length - 1; i >= 0; i--) {
    if (dishes[i].restaurantId === id) dishes.splice(i, 1);
  }
  return true;
}
function addDish(data) {
  const dish = {
    id: uuidv4(),
    restaurantId: data.restaurantId,
    period: data.period,
    category: data.category,
    name: data.name,
    icon: data.icon || 'utensils',
    image: data.image || null,
    taste: data.taste || null,
    label: data.label || null,
    price: data.price,
    desc: data.desc || '',
    // Formulation du produit (CAB) : une ligne par élément, saisie par le restaurant
    characteristics: data.characteristics || '',
    advantages: data.advantages || '',
    benefits: data.benefits || '',
  };
  dishes.push(dish);
  return dish;
}
function updateDish(id, patch) {
  const d = getDishById(id);
  if (!d) return null;
  Object.assign(d, patch);
  return d;
}
function deleteDish(id) {
  const idx = dishes.findIndex(d => d.id === id);
  if (idx === -1) return false;
  dishes.splice(idx, 1);
  return true;
}

// ─── Persistance PostgreSQL (sauvegarde/restauration de l'état complet) ──
// Voir services/database/supabase.js pour le détail de l'approche et ses limites.

// Codes promo des ambassadrices WAYI (créés depuis le back office, sauvegardés avec les données)
const ambassadorCodes = [];
function seedAmbassadorsOnce() {
  if (!ambassadorCodes.some(a => a.code === 'FRANO26')) {
    ambassadorCodes.push({
      code: 'FRANO26', name: 'Frano', phone: '', email: '', type: 'ambassadrice',
      percent: 15, deliveryPercent: 15, deliveryOrders: 3, maxDiscount: null,
      active: true, expiresAt: null, createdAt: '2026-12-24T20:10:00.000Z',
      label: '-15 % sur les plats de ta première commande et -15 % sur la livraison de tes 3 premières commandes',
    });
  }
}
seedAmbassadorsOnce();

function snapshotState() {
  return { mode: require('./mode').mode, users, drivers, merchants, admins, restaurants, dishes, reviews, orders, receipts, callLogs, ambassadorCodes, demoSeeded, partnersSeeded, cleanupsDone };
}

// Remplace le CONTENU des tableaux existants (sans changer leur référence,
// puisque toutes les routes les ont déjà importés par destructuring).
function replaceContents(arr, data) {
  if (!Array.isArray(data)) return;
  arr.length = 0;
  arr.push(...data);
}

function restoreState(saved) {
  if (!saved) return;
  replaceContents(users, saved.users);
  replaceContents(drivers, saved.drivers);
  replaceContents(merchants, saved.merchants);
  replaceContents(admins, saved.admins);
  replaceContents(restaurants, saved.restaurants);
  replaceContents(dishes, saved.dishes);
  replaceContents(reviews, saved.reviews);
  replaceContents(orders, saved.orders);
  replaceContents(receipts, saved.receipts);
  replaceContents(callLogs, saved.callLogs); // absent des anciennes sauvegardes : sans effet dans ce cas
  replaceContents(ambassadorCodes, saved.ambassadorCodes);
  seedAmbassadorsOnce();
  require('./mode').restoreMode(saved.mode); // absent des anciennes sauvegardes : sans effet
  if (saved.demoSeeded) demoSeeded = true;
  replaceContents(partnersSeeded, saved.partnersSeeded || []);
  purgeDemoAccounts();
  replaceContents(cleanupsDone, saved.cleanupsDone || []);
  if (process.env.DEMO_MENU !== '1') purgeDemoRestaurants();
  keepOnlyGuedaliaOnce();
  removeGuedaliaOnce();
  removeGuedaliaHistoryOnce();
}

// Nettoyage demande le 25/11/2026 : retirer tous les restaurants et plats
// existants et ne garder que Guedalia. S'execute une seule fois : les
// restaurants ajoutes ensuite ne sont jamais touches. Historique des commandes conserve.
function keepOnlyGuedaliaOnce() {
  const KEY = 'garder-uniquement-guedalia-2026-11-25';
  if (cleanupsDone.includes(KEY)) return;
  const keep = new Set(['resto-guedalia']);
  const gone = new Set(restaurants.filter(r => !keep.has(r.id)).map(r => r.id));
  for (let i = restaurants.length - 1; i >= 0; i--) if (gone.has(restaurants[i].id)) restaurants.splice(i, 1);
  let n = 0;
  for (let i = dishes.length - 1; i >= 0; i--) if (!keep.has(dishes[i].restaurantId)) { dishes.splice(i, 1); n++; }
  let m = 0;
  for (let i = merchants.length - 1; i >= 0; i--) if (gone.has(merchants[i].restaurantId)) { merchants.splice(i, 1); m++; }
  cleanupsDone.push(KEY);
  console.log(`[Store] Nettoyage : ${gone.size} restaurant(s), ${n} plat(s) et ${m} compte(s) restaurant retires. Seul Guedalia reste.`);
}

// Suppression demandee le 27/11/2026 : retirer Guedalia (restaurant, plats, compte).
// S'execute une seule fois. Historique des commandes et avis conserve.
function removeGuedaliaOnce() {
  const KEY = 'supprimer-guedalia-2026-11-27';
  if (cleanupsDone.includes(KEY)) return;
  const id = 'resto-guedalia';
  const r = restaurants.findIndex(x => x.id === id);
  if (r !== -1) restaurants.splice(r, 1);
  let n = 0;
  for (let i = dishes.length - 1; i >= 0; i--) if (dishes[i].restaurantId === id) { dishes.splice(i, 1); n++; }
  let m = 0;
  for (let i = merchants.length - 1; i >= 0; i--) if (merchants[i].restaurantId === id) { merchants.splice(i, 1); m++; }
  cleanupsDone.push(KEY);
  console.log(`[Store] Guedalia supprime : restaurant ${r !== -1 ? 'retire' : 'absent'}, ${n} plat(s), ${m} compte(s).`);
}

// Suppression demandee le 27/11/2026 : effacer aussi l'historique de Guedalia
// (commandes, recus, avis, appels du telemarketing). S'execute une seule fois.
function removeGuedaliaHistoryOnce() {
  const KEY = 'supprimer-historique-guedalia-2026-11-27';
  if (cleanupsDone.includes(KEY)) return;
  const id = 'resto-guedalia';
  const gone = new Set(orders.filter(o => o.restaurantId === id).map(o => o.id));
  const drop = (arr, test) => { let n = 0; for (let i = arr.length - 1; i >= 0; i--) if (test(arr[i])) { arr.splice(i, 1); n++; } return n; };
  const o = drop(orders, x => gone.has(x.id));
  const r = drop(receipts, x => gone.has(x.orderId));
  const v = drop(reviews, x => x.restaurantId === id || gone.has(x.orderId));
  const c = drop(callLogs, x => x.targetId === id || x.targetId === 'merchant-guedalia');
  cleanupsDone.push(KEY);
  console.log(`[Store] Historique Guedalia efface : ${o} commande(s), ${r} recu(s), ${v} avis, ${c} appel(s).`);
}

// Retour de Guedalia demande le 14/12/2026 : remet la fiche, les 15 plats
// (avec leurs nouvelles photos), le compte de l'espace restaurant (meme e-mail,
// meme mot de passe qu'avant) et la formule Ahossi, 4 plats par semaine.
// S'execute une seule fois ; les modifications faites ensuite ne sont jamais ecrasees.
function restoreGuedaliaOnce(RESTAURANT, DISHES, ACCOUNT) {
  const KEY = 'retour-guedalia-2026-12-14';
  if (cleanupsDone.includes(KEY)) return;
  if (!restaurants.find(r => r.id === RESTAURANT.id)) {
    restaurants.push({ icon: 'utensils', rating: null, verified: true, priorityScore: 60, momoMtn: null, momoMoov: null,
      createdAt: new Date().toISOString(), ...RESTAURANT, oldTaglines: undefined, oldPositions: undefined, plan: undefined, menuVersion: undefined });
  }
  let n = 0;
  for (const d of DISHES) {
    const old = dishes.find(x => x.id === d.id);
    if (old) { old.image = d.image; continue; }
    dishes.push({ icon: 'utensils', characteristics: '', advantages: '', benefits: '', ...d, since: undefined });
    n++;
  }
  let m = merchants.find(x => x.restaurantId === RESTAURANT.id || x.email === ACCOUNT.email);
  if (!m) {
    m = { id: ACCOUNT.id, role: 'merchant', restaurantId: RESTAURANT.id, name: ACCOUNT.name, email: ACCOUNT.email,
      phone: null, password: ACCOUNT.passwordHash,
      stats: { monthlyOrders: 0, monthlyRevenue: 0, totalOrders: 0, totalRevenue: 0 },
      createdAt: new Date().toISOString() };
    merchants.push(m);
  }
  m.suspended = false;
  const plan = PLATFORM_CONFIG.subscriptionPlans[RESTAURANT.plan];
  if (plan) {
    m.subscription = { plan: RESTAURANT.plan, monthlyFee: plan.price, active: true, since: new Date().toISOString() };
    const r = restaurants.find(x => x.id === RESTAURANT.id);
    if (r) r.priorityScore = 50 + plan.priority * 10;
  }
  cleanupsDone.push(KEY);
  console.log(`[Store] Guedalia remis sur la plateforme : ${n} plat(s), compte ${ACCOUNT.email}, formule ${RESTAURANT.plan}.`);
}

// Guedalia, seul restaurant en ligne pour le moment : 8 plats par semaine,
// au moins un dans chaque rubrique (demande du 14/12/2026)
function guedaliaPlusDePlatsOnce() {
  const KEY = 'guedalia-8-plats-2026-12-14';
  if (cleanupsDone.includes(KEY)) return;
  const r = restaurants.find(x => x.id === 'resto-guedalia');
  if (!r) return;
  r.weeklyDishes = 8;
  r.rotationBalanced = true;
  cleanupsDone.push(KEY);
  console.log('[Store] Guedalia : 8 plats par semaine, au moins un par rubrique.');
}

// Carte completee le 23/12/2026 : au moins 3 choix au petit-dejeuner, au dejeuner et au diner,
// et cette semaine (du 21/12) les nouveaux plats de la carte en avant
function guedaliaCarteCompleteOnce(R) {
  const KEY = 'guedalia-carte-complete-2026-12-23';
  if (cleanupsDone.includes(KEY)) return;
  const r = restaurants.find(x => x.id === 'resto-guedalia');
  if (!r) return;
  r.weeklyDishes = R.weeklyDishes;
  r.rotationQuota = R.rotationQuota;
  r.weekPicks = { ...(r.weekPicks || {}), [weekIndex()]: R.newDishIds };
  cleanupsDone.push(KEY);
  console.log(`[Store] Guedalia : carte completee, ${R.newDishIds.length} nouveaux plats en avant cette semaine.`);
}

// 24/12/2026 : Guedalia passe en formule Ahovi (5 plats par semaine), PLAN B mis en avant
function guedaliaAhoviOnce(R) {
  const KEY = 'guedalia-ahovi-2026-12-24';
  if (cleanupsDone.includes(KEY)) return;
  const r = restaurants.find(x => x.id === 'resto-guedalia');
  if (!r) return;
  r.weeklyDishes = R.weeklyDishes;
  r.rotationQuota = R.rotationQuota;
  r.weekPicks = {}; // plus de selection imposee : la rotation a 5 plats s'applique tout de suite
  cleanupsDone.push(KEY);
  console.log('[Store] Guedalia : formule Ahovi, 5 plats en ligne par semaine.');
}

// E-mail de bienvenue d'un restaurant cree depuis data/partenaires (mot de passe temporaire)
function envoyerIdentifiantsRestaurant(R, A, temp) {
  setTimeout(async () => {
    try {
      const { sendEmail } = require('../services/notifications');
      const mails = require('../services/email/templates');
      const html = mails.welcomeAccount({ name: A.name, role: `restaurant de ${R.name}`, email: A.email, password: temp,
        url: 'https://admin.wayibenin.com', extra: 'Une fois connecté, tu pourras gérer ton menu, tes prix et recevoir tes commandes.' });
      for (const to of [A.email, A.copyTo].filter(Boolean)) {
        const r = await sendEmail({ to, subject: `Bienvenue chez WAYI, compte restaurant ${R.name}`, html });
        console.log(`[Store] Identifiants de ${R.name} envoyes a ${to} : ${r && r.success ? 'ok' : 'echec'}`);
      }
    } catch (e) { console.log(`[Store] Envoi des identifiants de ${R.name} impossible : ${e.message}`); }
  }, 5000);
}

// Plats nommes d'apres le restaurant (« Pizza Guedalia »...) renommes « maison » :
// le nom du restaurant n'est jamais montre aux clients (23/12/2026)
function platsSansNomRestaurantOnce() {
  const KEY = 'plats-sans-nom-restaurant-2026-12-23';
  if (cleanupsDone.includes(KEY)) return;
  let n = 0;
  for (const r of restaurants) {
    const court = String(r.name || '').replace(/\b(restaurant|resto)\b/gi, '').trim();
    if (court.length < 4) continue;
    for (const d of dishes) {
      if (d.restaurantId !== r.id || typeof d.name !== 'string' || !d.name.includes(court)) continue;
      d.name = d.name.replace(court, 'maison').replace(/\s+/g, ' ').trim(); n++;
    }
  }
  cleanupsDone.push(KEY);
  console.log(`[Store] ${n} plat(s) renomme(s) sans le nom du restaurant.`);
}

// Restaurants et plats fictifs (menu de demonstration) : retires des donnees au demarrage.
// Les commandes passees restent dans l'historique.
function purgeDemoRestaurants() {
  const isDemo = (r) => r && (r.demo === true || String(r.id || '').startsWith('demo-resto-'));
  const gone = new Set(restaurants.filter(isDemo).map(r => r.id));
  if (!gone.size && !dishes.some(d => d.demo === true)) return 0;
  for (let i = restaurants.length - 1; i >= 0; i--) if (gone.has(restaurants[i].id)) restaurants.splice(i, 1);
  let n = 0;
  for (let i = dishes.length - 1; i >= 0; i--) {
    if (dishes[i].demo === true || gone.has(dishes[i].restaurantId)) { dishes.splice(i, 1); n++; }
  }
  for (let i = merchants.length - 1; i >= 0; i--) if (gone.has(merchants[i].restaurantId)) merchants.splice(i, 1);
  console.log(`[Store] ${gone.size} restaurant(s) fictif(s) et ${n} plat(s) de demonstration supprime(s).`);
  return gone.size;
}

// Comptes de demonstration d'origine (Adele, Kokou, Chantal) : retires des
// donnees sauvegardees au demarrage, ils ne doivent plus exister en ligne.
const DEMO_ACCOUNTS = [
  ['users', 'u1', 'adele@gmail.com'],
  ['drivers', 'dr1', 'kokou@wayi.bj'],
  ['drivers', 'dr2', 'chantal@wayi.bj'],
];
function purgeDemoAccounts() {
  const lists = { users, drivers };
  let removed = 0;
  for (const [kind, id, email] of DEMO_ACCOUNTS) {
    const list = lists[kind];
    const i = list.findIndex(a => a.id === id && String(a.email || '').toLowerCase() === email);
    if (i < 0) continue;
    list.splice(i, 1);
    removed++;
    for (const o of orders) {
      if (kind === 'users' && o.userId === id) { o.userId = 'supprime'; o.address = 'Adresse supprimee'; }
      if (kind === 'drivers' && o.driver?.id === id) o.driver = { id: 'supprime', name: 'Livreur (compte supprime)' };
    }
  }
  if (removed) console.log(`[Store] ${removed} compte(s) de demonstration supprime(s).`);
  return removed;
}

// Appelée une fois au démarrage du serveur, avant d'accepter des requêtes.
// Sauvegarde sur fichier (data/sauvegarde/*.json, la plus récente) : utilisée
// uniquement quand aucune base PostgreSQL n'est configurée (lancement en local).
function latestBackupFile() {
  const fs = require('fs');
  const path = require('path');
  if (process.env.DATA_FILE) return fs.existsSync(process.env.DATA_FILE) ? process.env.DATA_FILE : null;
  const dir = path.join(__dirname, 'sauvegarde');
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => f.startsWith('auto-') && f.endsWith('.json')).sort();
  return files.length ? path.join(dir, files[files.length - 1]) : null;
}

function hydrateFromBackupFile() {
  const file = latestBackupFile();
  if (!file) return false;
  try {
    const saved = JSON.parse(require('fs').readFileSync(file, 'utf8'));
    if (!saved || typeof saved !== 'object') return false;
    restoreState(saved);
    console.log(`[Store] Données chargées depuis la sauvegarde ${require('path').basename(file)} (${users.length} client(s), ${restaurants.length} restaurant(s), ${dishes.length} plat(s), ${orders.length} commande(s)).`);
    return true;
  } catch (e) {
    console.warn('[Store] Sauvegarde illisible, ignorée :', e.message);
    return false;
  }
}

// Vrai tant que l'etat de la base n'a pas pu etre lu au demarrage : aucune sauvegarde
// n'est alors faite, pour ne jamais ecraser les vraies donnees par celles de demo.
let persistBlocked = false;

async function hydrateFromDatabase() {
  if (!getPool()) { hydrateFromBackupFile(); return; } // Pas de base : on reprend la sauvegarde si elle existe
  // Apres un redemarrage du VPS, PostgreSQL peut mettre un moment a etre pret : on reessaie.
  let saved = null, ok = false;
  for (let i = 1; i <= 30 && !ok; i++) {
    try { saved = await loadAppState({ throwOnError: true }); ok = true; }
    catch (e) {
      console.warn(`[Store] Base injoignable (essai ${i}/30) : ${e.message}`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  if (!ok) {
    persistBlocked = true;
    console.error('[Store] ATTENTION : base injoignable au demarrage. Aucune sauvegarde ne sera faite tant que le serveur n\'aura pas ete redemarre avec la base disponible.');
    // On essaie quand meme de servir la derniere sauvegarde fichier, en lecture.
    hydrateFromBackupFile();
    return;
  }
  if (saved) {
    restoreState(saved);
    console.log(`[Store] État restauré depuis PostgreSQL (${orders.length} commande(s), ${users.length} utilisateur(s), ${restaurants.length} restaurant(s)).`);
  } else {
    console.log('[Store] Aucun état sauvegardé en base pour le moment — démarrage avec les données de démo (elles seront sauvegardées automatiquement).');
  }
}

// Copie fichier de l'etat toutes les heures (data/sauvegarde/auto-AAAAMMJJ-HH.json),
// 72 dernieres gardees : permet de revenir en arriere meme si la base est ecrasee.
let lastFileBackupHour = '';
function hourlyFileBackup(state) {
  try {
    const fs = require('fs'), path = require('path');
    const d = new Date();
    const tag = d.toISOString().slice(0, 13).replace(/[-T]/g, '');
    if (tag === lastFileBackupHour) return;
    const dir = path.join(__dirname, 'sauvegarde'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `auto-${tag.slice(0, 8)}-${tag.slice(8)}.json`), JSON.stringify(state));
    lastFileBackupHour = tag;
    const autos = fs.readdirSync(dir).filter(f => f.startsWith('auto-') && f.endsWith('.json')).sort();
    for (const f of autos.slice(0, Math.max(0, autos.length - 72))) fs.unlinkSync(path.join(dir, f));
  } catch (e) { console.warn('[Store] Copie horaire impossible :', e.message); }
}

// Remplace les mots de passe de démonstration par ceux définis dans l'environnement du serveur (.env).
// Appelée à CHAQUE démarrage, APRÈS la restauration de l'état sauvegardé (qui contient l'ancien hash).
//   ADMIN_PASSWORD : mot de passe du compte administrateur (10 caractères minimum)
//   ADMIN_EMAIL    : (facultatif) e-mail de connexion de l'administrateur
//   DEMO_PASSWORD  : (facultatif) mot de passe des comptes de démo client et livreurs
function applySecurityOverrides() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, DEMO_PASSWORD } = process.env;
  const admin = admins[0];

  if (admin && ADMIN_EMAIL && ADMIN_EMAIL.trim()) admin.email = ADMIN_EMAIL.trim();
  if (admin && ADMIN_PASSWORD) {
    if (ADMIN_PASSWORD.length < 10) console.warn('[SECURITY] ADMIN_PASSWORD fait moins de 10 caractères : ignoré.');
    else admin.password = bcrypt.hashSync(ADMIN_PASSWORD, 10);
  }

  if (DEMO_PASSWORD) {
    if (DEMO_PASSWORD.length < 10) console.warn('[SECURITY] DEMO_PASSWORD fait moins de 10 caractères : ignoré.');
    else {
      const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
      for (const acc of [...users, ...drivers]) if (['u1', 'd1', 'd2'].includes(acc.id)) acc.password = hash;
    }
  }

  // En production, on prévient bruyamment si le compte admin garde le mot de passe de démo.
  if (process.env.NODE_ENV === 'production' && admin && bcrypt.compareSync('wayi2026', admin.password)) {
    console.warn('[SECURITY] Le compte administrateur utilise encore le mot de passe de démo, connu de tous. Définissez ADMIN_PASSWORD dans le .env du serveur.');
  }
}

// Appelée périodiquement + à l'arrêt du serveur (voir server.js). Un verrou simple
// évite deux sauvegardes qui se chevaucheraient si l'une prend plus de temps que prévu.
let saveInFlight = false;
async function persistToDatabase() {
  if (!getPool() || saveInFlight || persistBlocked) return false;
  saveInFlight = true;
  try {
    const state = snapshotState();
    hourlyFileBackup(state);
    return await saveAppState(state);
  } finally {
    saveInFlight = false;
  }
}

// ─── MENU DE DÉMONSTRATION (Cotonou) ──────────────────────────
// Semé une seule fois, uniquement sur une plateforme encore vide (aucun
// restaurant, partenaire ni commande). Désactivable avec NO_DEMO_MENU=1.
// Vrais restaurants partenaires (data/partenaires) : inseres une seule fois, avec leurs plats.
function seedPartners() {
  const fs = require('fs'), path = require('path');
  const dir = path.join(__dirname, 'partenaires');
  if (!fs.existsSync(dir)) return 0;
  let added = 0;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js'))) {
    const { RESTAURANT, DISHES, ACCOUNT } = require(path.join(dir, f));
    // Restaurant retire puis remis sur la plateforme : retour unique (fiche, plats, compte, formule)
    if (RESTAURANT.id === 'resto-guedalia') { restoreGuedaliaOnce(RESTAURANT, DISHES, ACCOUNT); guedaliaPlusDePlatsOnce(); }
    const known = restaurants.find(r => r.id === RESTAURANT.id);
    // Compte de l'espace restaurant, cree une seule fois
    const accKey = `compte:${RESTAURANT.id}`;
    if (ACCOUNT && !partnersSeeded.includes(accKey) && !merchants.some(m => m.restaurantId === RESTAURANT.id || m.email === ACCOUNT.email)) {
      // Pas d'empreinte fournie : mot de passe temporaire genere ici et envoye par e-mail
      let pwd = ACCOUNT.passwordHash, temp = null;
      if (!pwd) {
        temp = Math.random().toString(36).slice(-8) + Math.random().toString(36).slice(-2).toUpperCase();
        pwd = bcrypt.hashSync(temp, 10);
      }
      if (temp) envoyerIdentifiantsRestaurant(RESTAURANT, ACCOUNT, temp);
      merchants.push({
        id: ACCOUNT.id, role: 'merchant', restaurantId: RESTAURANT.id, name: ACCOUNT.name, email: ACCOUNT.email,
        phone: ACCOUNT.phone || null, password: pwd,
        subscription: { plan: 'free', monthlyFee: 0, active: true },
        stats: { monthlyOrders: 0, monthlyRevenue: 0, totalOrders: 0, totalRevenue: 0 },
        createdAt: new Date().toISOString(),
      });
      partnersSeeded.push(accKey);
      console.log(`[Store] Compte restaurant cree : ${ACCOUNT.email}`);
    }
    if (known && (RESTAURANT.oldTaglines || []).includes(known.tagline)) known.tagline = RESTAURANT.tagline;
    if (known && RESTAURANT.weeklyDishes && known.weeklyDishes === undefined) known.weeklyDishes = RESTAURANT.weeklyDishes;
    if (known && RESTAURANT.logoOverlay && !known.logoOverlay) known.logoOverlay = RESTAURANT.logoOverlay;
    if (known && RESTAURANT.rotationOrder && known.rotationOrder === undefined) known.rotationOrder = RESTAURANT.rotationOrder;
    if (known && (RESTAURANT.oldPositions || []).some(([a, b]) => known.lat === a && known.lng === b)) {
      known.lat = RESTAURANT.lat; known.lng = RESTAURANT.lng; known.zone = RESTAURANT.zone;
    }
    // Plats ajoutes apres coup (nouvelle version de la carte) : inseres une seule fois
    for (let v = 2; v <= (RESTAURANT.menuVersion || 1); v++) {
      const key = `${RESTAURANT.id}:plats-v${v}`;
      if (!known || partnersSeeded.includes(key)) continue;
      for (const d of DISHES.filter(x => x.since === v)) {
        if (!dishes.find(x => x.id === d.id)) { dishes.push({ icon: 'utensils', characteristics: '', advantages: '', benefits: '', ...d, since: undefined }); added++; }
      }
      partnersSeeded.push(key);
      console.log(`[Store] ${RESTAURANT.name} : plats de la version ${v} ajoutes`);
    }
    // Photos arrivees apres coup : un plat cache faute de photo recoit sa photo et devient visible
    // (seulement s'il n'a pas encore d'image : une photo changee depuis le dashboard n'est pas ecrasee)
    if (known) {
      for (const d of DISHES.filter(x => x.image && x.photoReady)) {
        const cur = dishes.find(x => x.id === d.id);
        if (cur && !cur.image) { cur.image = d.image; cur.available = true; console.log(`[Store] ${RESTAURANT.name} : photo ajoutee, ${d.name} visible`); }
      }
    }
    if (RESTAURANT.id === 'resto-guedalia' && known) {
      guedaliaCarteCompleteOnce({ ...RESTAURANT, newDishIds: DISHES.filter(d => d.since === 3).map(d => d.id) });
    }
    if (RESTAURANT.id === 'resto-guedalia' && known && RESTAURANT.plan === 'ahovi') guedaliaAhoviOnce(RESTAURANT);
    if (known) platsSansNomRestaurantOnce();
    // Formule du contrat appliquee une seule fois au compte du restaurant
    const planKey = `${RESTAURANT.id}:formule-${RESTAURANT.plan}`;
    const plan = RESTAURANT.plan && PLATFORM_CONFIG.subscriptionPlans[RESTAURANT.plan];
    if (plan && !partnersSeeded.includes(planKey)) {
      const m = merchants.find(x => x.restaurantId === RESTAURANT.id);
      if (m) {
        m.subscription = { plan: RESTAURANT.plan, monthlyFee: plan.price, active: true, since: new Date().toISOString() };
        if (known) known.priorityScore = 50 + plan.priority * 10;
        partnersSeeded.push(planKey);
        console.log(`[Store] ${RESTAURANT.name} : formule ${plan.label} appliquee`);
      }
    }
    // Retrait unique des photos des plats (le restaurant enverra ses vraies photos)
    const photoKey = RESTAURANT.photosRemoved && `${RESTAURANT.id}:${RESTAURANT.photosRemoved}`;
    if (photoKey && !partnersSeeded.includes(photoKey)) {
      let n = 0;
      for (const d of dishes) if (d.restaurantId === RESTAURANT.id && d.image) { d.image = null; n++; }
      partnersSeeded.push(photoKey);
      console.log(`[Store] ${RESTAURANT.name} : ${n} photo(s) de plats retiree(s)`);
    }
    // Priorite d'affichage toujours alignee sur la formule (Aholou 80, Ahossi 70, Ahovi 60)
    const prioScore = plan ? 50 + plan.priority * 10 : 60;
    if (known && plan) known.priorityScore = prioScore;
    if (partnersSeeded.includes(RESTAURANT.id)) continue;
    if (!restaurants.find(r => r.id === RESTAURANT.id)) {
      restaurants.push({ icon: 'utensils', rating: null, verified: true, priorityScore: prioScore, momoMtn: null, momoMoov: null,
        createdAt: new Date().toISOString(), ...RESTAURANT, oldTaglines: undefined, oldPositions: undefined, plan: undefined, menuVersion: undefined, weeklyDishes: RESTAURANT.weeklyDishes, rotationOrder: RESTAURANT.rotationOrder });
    }
    for (const d of DISHES) {
      if (dishes.find(x => x.id === d.id)) continue;
      dishes.push({ icon: 'utensils', characteristics: '', advantages: '', benefits: '', ...d, since: undefined });
      added++;
    }
    partnersSeeded.push(RESTAURANT.id);
    console.log(`[Store] Restaurant partenaire ajoute : ${RESTAURANT.name} (${DISHES.length} plats)`);
  }
  seedReviewAccount();
  return added;
}

// Compte de test pour la verification des stores (cree une seule fois)
function seedReviewAccount() {
  const A = require('./comptes-revue');
  const key = 'compte:revue-stores';
  if (partnersSeeded.includes(key) || users.some(u => u.email === A.email)) return;
  users.push({
    id: A.id, name: A.name, phone: A.phone, email: A.email, password: A.passwordHash, avatar: 'T',
    city: 'Abomey-Calavi', addresses: [], favoriteDishes: [],
    location: { lat: 6.441, lng: 2.352, zone: 'Abomey-Calavi' },
    emailVerified: true, loyaltyPoints: 0, ordersCount: 0, savedTotal: 0,
    wayiPlus: { count: 0, target: 10, active: false }, reviewAccount: true,
    createdAt: new Date().toISOString(),
  });
  partnersSeeded.push(key);
  console.log('[Store] Compte de test des stores cree : ' + A.email);
}

function seedDemoMenuIfEmpty() {
  // Plus de restaurants fictifs sur la plateforme. Menu de demonstration seulement
  // pour les tests automatiques (DEMO_MENU=1), jamais en ligne.
  if (process.env.DEMO_MENU !== '1' || process.env.NODE_ENV === 'production') return 0;
  if (demoSeeded) return 0;
  if (restaurants.length || merchants.length || orders.length || dishes.length) return 0;
  const { DEMO_RESTAURANTS, DEMO_DISHES } = require('./demoMenu');
  for (const r of DEMO_RESTAURANTS) {
    restaurants.push({
      id: r.id, name: r.name, icon: 'utensils', logo: null, tagline: r.tagline,
      rating: null,            // aucune note inventée
      verified: false,         // pas encore labellisé : à valider avec le vrai restaurant
      demo: true,
      priorityScore: 50, zone: r.zone, lat: r.lat, lng: r.lng, prepTime: r.prepTime,
    });
  }
  for (const d of DEMO_DISHES) {
    const dish = addDish({
      restaurantId: `demo-resto-${d.resto}`, period: d.period, category: d.category, name: d.name,
      image: d.image, taste: d.taste, price: d.price, label: d.label, desc: d.desc,
      characteristics: d.characteristics, advantages: d.advantages, benefits: d.benefits,
    });
    dish.demo = true;
  }
  demoSeeded = true;
  return DEMO_DISHES.length;
}

module.exports = { isRestaurantOpen, ambassadorCodes, fixedLocationFor, applyFixedLocation, snapshotState, restoreState, outOfZone, outOfZoneMessage,
  PLATFORM_CONFIG, PERIODS, CATEGORIES, TASTES, DISH_LABELS, currentPeriod, beninHour, seedDemoMenuIfEmpty, seedPartners, travelMinutes, driversWithin,
  restaurants, dishes, users, drivers, merchants, admins, reviews, orders, receipts, callLogs,
  enrichDish, getMenu, getDishById, isDishOnline, rotationFor, weekIndex, weekBounds, getRestaurantById, getDishesByRestaurant,
  getUserById, getOrdersByUser, addOrder, updateOrder,
  createPendingRegistration, getPendingRegistration, deletePendingRegistration,
  generateReceipt, getReceiptByOrderId, setOrderStatus, addRating,
  getGlobalAvgDeliveryMinutes, getDriverPerformance, PERFORMANCE_BENCHMARKS,
  calcDistance, calcDeliveryFee, findNearestDriver, findNearbyDrivers, enrichUserProfile,
  addRestaurant, updateRestaurant, deleteRestaurant, addDish, updateDish, deleteDish,
  hydrateFromDatabase, persistToDatabase, applySecurityOverrides,
};
