// ============================================================
// WAYI — Routes Super Admin (Backoffice)
// Gère les restaurants partenaires, le menu du jour et la
// supervision globale de la plateforme.
// ============================================================
const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { sendEmail } = require('../services/notifications');
const mails = require('../services/email/templates');
const {
  admins, restaurants, dishes, drivers, merchants, orders, users, callLogs,
  PERIODS, CATEGORIES, TASTES, PLATFORM_CONFIG,
  addRestaurant, updateRestaurant, deleteRestaurant,
  addDish, updateDish, deleteDish, getDishById, enrichDish,
  getGlobalAvgDeliveryMinutes, getDriverPerformance, PERFORMANCE_BENCHMARKS,
} = require('../data/store');
const { auth, signToken } = require('../middleware/auth');
const telemarketing = require('../services/telemarketing');
const { settleManualPayment } = require('../services/payment/manual');
const { normalizeBeninMomo } = require('../utils/phone');

const router = express.Router();

const adminAuth = (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Accès réservé au super admin' });
  const admin = admins.find(a => a.id === req.user.id);
  if (!admin) return res.status(403).json({ error: 'Accès réservé au super admin' });
  req.admin = admin;
  next();
};


// Valide et normalise les numéros Mobile Money d'un restaurant (corps de requête). Renvoie une erreur ou null.
function cleanMomoFields(body) {
  for (const key of ['momoMtn', 'momoMoov']) {
    if (!(key in body)) continue;
    const n = normalizeBeninMomo(body[key]);
    if (n === false) return `Numéro ${key === 'momoMtn' ? 'MTN MoMo' : 'Moov Money'} invalide (ex : 01 42 43 63 87).`;
    body[key] = n; // null = effacé
  }
  return null;
}

// POST /api/admin/login — authentification sécurisée (bcrypt + JWT)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Identifiant et mot de passe requis' });
    const admin = admins.find(a => a.email === email || a.phone === email);
    if (!admin) return res.status(401).json({ error: 'Identifiants incorrects' });
    const valid = await bcrypt.compare(password, admin.password).catch(() => false);
    if (!valid) return res.status(401).json({ error: 'Identifiants incorrects' });
    const token = signToken({ id: admin.id, role: 'admin', email: admin.email });
    const { password: _, inbox: _inbox, fcmTokens: _fcm, ...safe } = admin;
    res.json({ token, admin: safe, message: 'Connexion admin réussie' });
  } catch {
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/admin/me
router.get('/me', auth, adminAuth, (req, res) => {
  const { password: _, inbox: _inbox, fcmTokens: _fcm, ...safe } = req.admin;
  res.json(safe);
});

// GET /api/admin/dashboard — vue d'ensemble de la plateforme
router.get('/dashboard', auth, adminAuth, (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const todayOrders = orders.filter(o => o.createdAt?.startsWith(today));
  const delivered = orders.filter(o => o.status === 'delivered');
  const totalRevenue = delivered.reduce((s, o) => s + o.total, 0);
  const platformRevenue = delivered.reduce((s, o) => s + Math.round(o.subtotal * PLATFORM_CONFIG.commissionRate), 0);
  const avgDeliveryMinutes = getGlobalAvgDeliveryMinutes();
  const driverPerformance = getDriverPerformance();

  res.json({
    stats: {
      totalOrders: orders.length,
      todayOrders: todayOrders.length,
      totalRevenue,
      platformRevenue,
      restaurantsCount: restaurants.length,
      dishesCount: dishes.length,
      driversOnline: drivers.filter(d => d.status === 'available').length,
      driversTotal: drivers.length,
      merchantsCount: merchants.length,
      pendingOrders: orders.filter(o => !['delivered', 'cancelled'].includes(o.status)).length,
      unassignedOrders: orders.filter(o => !o.driver && !['delivered', 'cancelled'].includes(o.status)).length,
      avgDeliveryMinutes: avgDeliveryMinutes !== null ? Math.round(avgDeliveryMinutes) : null,
      underperformingDrivers: driverPerformance.filter(d => d.underperforming).length,
    },
    recentOrders: [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 10)
      .map(o => ({ ...o, restaurantLogo: restaurants.find(r => r.id === o.restaurantId)?.logo || null })),
  });
});

// ── RESTAURANTS (le super admin ajoute/édite les restaurants partenaires) ──

// GET /api/admin/restaurants
router.get('/restaurants', auth, adminAuth, (req, res) => {
  const { rotationFor, PLATFORM_CONFIG: CFG } = require('../data/store');
  const list = restaurants.map(r => {
    const mine = dishes.filter(d => d.restaurantId === r.id);
    const online = rotationFor(r);
    const m = merchants.find(x => x.restaurantId === r.id);
    const plan = m?.subscription?.plan && CFG.subscriptionPlans[m.subscription.plan];
    const week = mine.filter(d => online.has(d.id));
    return {
      ...r,
      dishesCount: mine.length,
      onlineCount: week.length,
      cover: (week.find(d => d.image) || mine.find(d => d.image))?.image || null,
      thisWeek: week.slice(0, 6).map(d => ({ id: d.id, name: d.name, image: d.image || null, price: d.price })),
      plan: plan ? { id: m.subscription.plan, label: plan.label, price: plan.price, maxDishes: plan.maxDishes } : null,
      account: m ? { email: m.email, name: m.name } : null,
      ordersCount: orders.filter(o => o.restaurantId === r.id && o.status !== 'cancelled').length,
    };
  });
  res.json({ restaurants: list, total: list.length });
});

// POST /api/admin/restaurants — ajouter un restaurant propriétaire de plats
router.post('/restaurants', auth, adminAuth, (req, res) => {
  const { name, lat, lng } = req.body;
  if (!name || lat === undefined || lng === undefined) return res.status(400).json({ error: 'name, lat et lng requis' });
  const momoErr = cleanMomoFields(req.body);
  if (momoErr) return res.status(400).json({ error: momoErr });
  const restaurant = addRestaurant(req.body);
  res.status(201).json({ restaurant, message: 'Restaurant ajouté' });
});

// PUT /api/admin/restaurants/:id
router.put('/restaurants/:id', auth, adminAuth, (req, res) => {
  const momoErr = cleanMomoFields(req.body);
  if (momoErr) return res.status(400).json({ error: momoErr });
  // Champs de l'affiche geres uniquement par le serveur
  const { poster: _p, approvedAt: _a, logoRequestedAt: _l, ...patch } = req.body || {};
  const hadLogo = !!restaurants.find(x => x.id === req.params.id)?.logo;
  const restaurant = updateRestaurant(req.params.id, patch);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant introuvable' });
  // Logo ajoute a un restaurant deja valide qui attendait : affiche envoyee automatiquement (une fois)
  if (!hadLogo && restaurant.logo && restaurant.approvedAt && !restaurant.poster?.sentAt) {
    setTimeout(() => approveRestaurant(restaurant).catch(() => {}), 1500);
  }
  res.json({ restaurant, message: 'Restaurant mis à jour' });
});

// DELETE /api/admin/restaurants/:id
router.delete('/restaurants/:id', auth, adminAuth, (req, res) => {
  const ok = deleteRestaurant(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Restaurant introuvable' });
  res.json({ message: 'Restaurant et ses plats retirés' });
});

// ── MENU DU JOUR (le super admin gère les plats et leur restaurant d'origine) ──

// GET /api/admin/dishes — tous les plats (avec badge restaurant)
router.get('/dishes', auth, adminAuth, (req, res) => {
  const { period, category, restaurantId } = req.query;
  let result = [...dishes];
  if (period) result = result.filter(d => d.period === period);
  if (category) result = result.filter(d => d.category === category);
  if (restaurantId) result = result.filter(d => d.restaurantId === restaurantId);
  const { isDishOnline } = require('../data/store');
  res.json({ dishes: result.map(d => ({ ...enrichDish(d), onlineThisWeek: isDishOnline(d) })), periods: PERIODS, categories: CATEGORIES, tastes: TASTES, total: result.length });
});

// POST /api/admin/dishes — ajouter un plat au menu du jour + assigner son restaurant
router.post('/dishes', auth, adminAuth, (req, res) => {
  const { restaurantId, period, category, name, price } = req.body;
  if (!restaurantId || !period || !category || !name || !price) {
    return res.status(400).json({ error: 'restaurantId, period, category, name et price requis' });
  }
  if (!restaurants.find(r => r.id === restaurantId)) return res.status(404).json({ error: 'Restaurant introuvable' });
  if (!PERIODS.find(p => p.id === period)) return res.status(400).json({ error: 'Période invalide' });
  if (!CATEGORIES.find(c => c.id === category)) return res.status(400).json({ error: 'Catégorie invalide' });

  const dish = addDish(req.body);
  res.status(201).json({ dish: enrichDish(dish), message: 'Plat ajouté au menu du jour' });
});

// POST /api/admin/dishes/photo { restaurantId, data (base64), ext } : photo d'un plat ajoutee par l'equipe
router.post('/dishes/photo', auth, adminAuth, (req, res) => {
  const fs = require('fs'); const path = require('path');
  const { data, ext, restaurantId } = req.body || {};
  const type = String(ext || 'jpg').toLowerCase().replace('jpeg', 'jpg');
  if (!['jpg', 'png', 'webp'].includes(type)) return res.status(400).json({ error: 'Format non accepté' });
  const buf = Buffer.from(String(data || ''), 'base64');
  if (buf.length < 1000 || buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: 'Photo vide ou trop lourde' });
  const sig = buf.subarray(0, 4).toString('hex');
  if (!(sig.startsWith('ffd8ff') || sig.startsWith('89504e47') || sig.startsWith('52494646'))) return res.status(400).json({ error: "Ce fichier n'est pas une image." });
  const dir = path.join(__dirname, '..', 'uploads', 'dishes'); fs.mkdirSync(dir, { recursive: true });
  const safeId = String(restaurantId || 'admin').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 60) || 'admin';
  const name = `${safeId}-${uuidv4()}.${type}`;
  fs.writeFileSync(path.join(dir, name), buf);
  const base = (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  res.status(201).json({ url: `${base}/uploads/dishes/${name}` });
});

// PUT /api/admin/dishes/:id
router.put('/dishes/:id', auth, adminAuth, (req, res) => {
  const dish = updateDish(req.params.id, req.body);
  if (!dish) return res.status(404).json({ error: 'Plat introuvable' });
  if (req.body?.image) posterOnDishPhoto(dish.restaurantId, dish.id);
  res.json({ dish: enrichDish(dish), message: 'Plat mis à jour' });
});

// DELETE /api/admin/dishes/:id
router.delete('/dishes/:id', auth, adminAuth, (req, res) => {
  const ok = deleteDish(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Plat introuvable' });
  res.json({ message: 'Plat retiré du menu' });
});

// ── SUPERVISION ──────────────────────────────────────────────

// GET /api/admin/orders — toutes les commandes (filtrable)
router.get('/orders', auth, adminAuth, (req, res) => {
  const { status } = req.query;
  let result = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (status) result = result.filter(o => o.status === status);
  const logo = (id) => restaurants.find(r => r.id === id)?.logo || null;
  res.json({ orders: result.map(o => ({ ...o, restaurantLogo: logo(o.restaurantId) })), total: result.length });
});

// PUT /api/admin/orders/:id/payment — confirmer ou rejeter un paiement Mobile Money manuel
router.put('/orders/:id/payment', auth, adminAuth, (req, res) => {
  const { action } = req.body;
  const order = orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Commande introuvable' });
  if (!['confirm', 'reject'].includes(action)) return res.status(400).json({ error: 'action doit être confirm ou reject' });
  // FedaPay : l'admin a vu la transaction approuvee sur le tableau de bord FedaPay et confirme a la main
  if (order.paymentProvider === 'fedapay' && action === 'confirm') {
    if (order.paymentStatus !== 'paid') {
      order.paymentStatus = 'paid';
      order.paidAt = new Date().toISOString();
      order.paymentConfirmedBy = req.admin?.id || 'admin';
      order.paymentConfirmedManually = true;
      try { const { emitOrderStatusChange } = require('../services/realtime'); emitOrderStatusChange(order.id, order.status, { paymentConfirmed: true }); } catch (_) {}
      try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') persistToDatabase(); } catch (_) {}
    }
    return res.json({ order });
  }
  if (order.paymentProvider !== 'manual') return res.status(409).json({ error: "Cette commande n'est pas en paiement manuel." });
  settleManualPayment(order, action, req.admin?.id || 'admin');
  res.json({ order });
});

// POST /api/admin/orders/:id/payment/check : redemande a FedaPay si le paiement est passe
router.post('/orders/:id/payment/check', auth, adminAuth, async (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Commande introuvable' });
  if (order.paymentProvider !== 'fedapay') return res.status(409).json({ error: "Cette commande n'est pas payée par FedaPay." });
  try {
    const { confirmFedapayOrder } = require('./payments');
    const r = await confirmFedapayOrder(order);
    if (r.ok) {
      try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') await persistToDatabase(); } catch (_) {}
      return res.json({ ok: true, order });
    }
    return res.status(r.pending ? 409 : 402).json({ ok: false, pending: !!r.pending, error: r.error, order });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'FedaPay ne répond pas : ' + e.message });
  }
});

// POST /api/admin/orders/purge { keep: [ids], confirm: 'SUPPRIMER' }
// Supprime les commandes de test. Une copie de tout est gardee sur le serveur avant.
router.post('/orders/purge', auth, adminAuth, async (req, res) => {
  const keep = new Set((Array.isArray(req.body?.keep) ? req.body.keep : []).map(String));
  if (req.body?.confirm !== 'SUPPRIMER') return res.status(400).json({ error: 'Confirmation manquante' });
  if (!keep.size) return res.status(400).json({ error: 'Indique au moins une commande à garder' });
  const store = require('../data/store');
  const removed = orders.filter(o => !keep.has(String(o.id)));
  try {
    const fs = require('fs'); const path = require('path');
    const dir = path.join(__dirname, '..', 'data', 'sauvegarde'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `commandes-supprimees-${Date.now()}.json`), JSON.stringify({ at: new Date().toISOString(), by: req.admin?.id || 'admin', orders: removed, receipts: (store.receipts || []).filter(r => !keep.has(String(r.orderId))) }, null, 1));
  } catch (e) { return res.status(500).json({ error: 'Sauvegarde impossible, rien supprimé : ' + e.message }); }
  const kept = orders.filter(o => keep.has(String(o.id)));
  orders.length = 0; orders.push(...kept);
  if (Array.isArray(store.receipts)) { const kr = store.receipts.filter(r => keep.has(String(r.orderId))); store.receipts.length = 0; store.receipts.push(...kr); }
  try { if (typeof store.persistToDatabase === 'function') await store.persistToDatabase(); } catch (_) {}
  res.json({ ok: true, removed: removed.map(o => o.id), kept: kept.map(o => o.id) });
});

// PUT /api/admin/orders/:id/assign-driver — attribution manuelle d'un livreur par l'admin
router.put('/orders/:id/assign-driver', auth, adminAuth, (req, res) => {
  const { driverId } = req.body;
  if (!driverId) return res.status(400).json({ error: 'driverId requis' });

  const order = orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Commande introuvable' });
  if (['delivered', 'cancelled'].includes(order.status)) return res.status(409).json({ error: 'Cette commande est déjà terminée' });

  const driver = drivers.find(d => d.id === driverId);
  if (!driver) return res.status(404).json({ error: 'Livreur introuvable' });

  order.driver = { id: driver.id, name: driver.name, phone: driver.phone, vehicle: driver.vehicle, rating: driver.stats.rating };
  order.pingStatus = 'accepted';
  order.pingedDriverId = null;
  order.pingCandidates = [];
  driver.status = 'busy';

  try {
    const { emitOrderStatusChange, emitToUser } = require('../services/realtime');
    emitOrderStatusChange(order.id, order.status, { driver: order.driver, assignedByAdmin: true });
    emitToUser(driver.id, 'order:ping', {
      orderId: order.id, restaurantName: order.restaurantName, restaurantIcon: order.restaurantIcon,
      items: order.items, subtotal: order.subtotal, deliveryFee: order.deliveryFee, address: order.address,
      estimatedEarnings: Math.round((order.deliveryFee || 0) * PLATFORM_CONFIG.driverShare),
      assignedByAdmin: true, expiresInSec: 0,
    });
  } catch {}

  res.json({ message: `${driver.name} assigné à la commande ${order.id}`, order });
});

// POST /api/admin/drivers — créer un compte livreur et lui envoyer ses identifiants par e-mail
router.post('/drivers', auth, adminAuth, async (req, res) => {
  const { name, email, phone, vehicleType, vehiclePlate } = req.body;
  if (!name || !email) return res.status(400).json({ error: 'Nom et e-mail requis' });
  if (drivers.find(d => d.email === email)) return res.status(409).json({ error: 'Cet e-mail est déjà utilisé' });

  // Mot de passe temporaire généré côté serveur — le livreur se connecte avec, reçu par e-mail.
  // (Pas encore de "changer mon mot de passe" côté app livreur — à ajouter si besoin plus tard.)
  const tempPassword = Math.random().toString(36).slice(-8) + Math.random().toString(36).slice(-2).toUpperCase();
  const hashed = await bcrypt.hash(tempPassword, 10);

  const newDriver = {
    id: uuidv4(), role: 'driver', name, email, phone: phone || null,
    password: hashed,
    avatar: name[0].toUpperCase(),
    vehicle: { type: vehicleType || 'moto', plate: vehiclePlate || '' },
    status: 'offline', suspended: false,
    location: { lat: 6.3725, lng: 2.3838, updatedAt: null },
    stats: { totalDeliveries: 0, monthlyEarnings: 0, rating: 5, ratingCount: 0, completionRate: 100 },
    fieldCaptures: [],
    createdAt: new Date().toISOString(),
  };
  drivers.push(newDriver);

  const emailResult = await sendEmail({
    to: email,
    subject: 'Bienvenue chez WAYI, ton compte livreur',
    html: mails.welcomeAccount({ name, role: 'livreur', email, password: tempPassword, url: 'https://driver.wayibenin.com', extra: "Connecte-toi, passe « En ligne » et les courses arrivent directement dans ton espace livreur." }),
  });
  // Même filet de sécurité qu'à l'inscription client : si l'envoi échoue vraiment,
  // on ne bloque pas la création du compte, on renvoie le mot de passe à l'admin
  // pour qu'il puisse le transmettre au livreur par un autre canal.
  const emailFailed = !emailResult?.success;

  const { password: _, inbox: _inbox, fcmTokens: _fcm, ...safeDriver } = newDriver;
  res.status(201).json({
    driver: safeDriver,
    message: 'Livreur créé',
    emailSimulated: !!emailResult?.simulated || emailFailed,
    devPassword: (emailFailed || (emailResult?.simulated && process.env.NODE_ENV !== 'production')) ? tempPassword : undefined,
  });
});

// POST /api/admin/drivers/:id/resend-access : nouveau mot de passe temporaire renvoye par e-mail au livreur
router.post('/drivers/:id/resend-access', auth, adminAuth, async (req, res) => {
  const d = drivers.find(x => x.id === req.params.id);
  if (!d) return res.status(404).json({ error: 'Livreur introuvable' });
  if (!d.email) return res.status(409).json({ error: "Ce livreur n'a pas d'e-mail." });
  const tempPassword = Math.random().toString(36).slice(-8) + Math.random().toString(36).slice(-2).toUpperCase();
  d.password = await bcrypt.hash(tempPassword, 10);
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') await persistToDatabase(); } catch (_) {}
  const r = await sendEmail({
    to: d.email,
    subject: 'WAYI : tes identifiants livreur',
    html: mails.welcomeAccount({ name: d.name, role: 'livreur', email: d.email, password: tempPassword, url: 'https://driver.wayibenin.com', extra: 'Ton compte livreur est déjà activé. Connecte-toi, passe « En ligne » et les courses arrivent directement dans ton espace livreur.' }),
  });
  res.json({ ok: !!r?.success, email: d.email, simulated: !!r?.simulated });
});

// POST /api/admin/merchants/:id/resend-access { showPassword? } : nouveau mot de passe temporaire
// renvoye par e-mail au restaurant ; showPassword le renvoie aussi a l'equipe (envoi par WhatsApp si l'e-mail n'arrive pas)
router.post('/merchants/:id/resend-access', auth, adminAuth, async (req, res) => {
  const m = merchants.find(x => x.id === req.params.id);
  if (!m) return res.status(404).json({ error: 'Compte restaurant introuvable' });
  // Mot de passe choisi par l'equipe (simple, en minuscules) ou genere automatiquement
  const chosen = String(req.body?.password || '').trim();
  if (chosen && chosen.length < 6) return res.status(400).json({ error: 'Mot de passe : 6 caractères minimum' });
  const tempPassword = chosen || Math.random().toString(36).slice(-8) + Math.random().toString(36).slice(-2).toUpperCase();
  m.password = await bcrypt.hash(tempPassword, 10);
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') await persistToDatabase(); } catch (_) {}
  const r = restaurants.find(x => x.id === m.restaurantId);
  const e = await sendEmail({
    to: m.email,
    subject: 'WAYI : vos identifiants restaurant',
    html: mails.welcomeAccount({ name: m.name, role: `restaurant de ${r?.name || ''}`, email: m.email, password: tempPassword, url: 'https://admin.wayibenin.com', extra: 'Une fois connecté, tu pourras gérer ton menu, tes prix et recevoir tes commandes.' }),
  });
  res.json({ ok: !!e?.success, email: m.email, emailError: e?.success ? undefined : e?.error, ...(req.body?.showPassword ? { password: tempPassword } : {}) });
});

// POST /api/admin/clients/menu-mail { clientIds: [...] } : envoie le menu de la semaine par e-mail aux clients choisis
router.post('/clients/menu-mail', auth, adminAuth, async (req, res) => {
  const ids = Array.isArray(req.body?.clientIds) ? req.body.clientIds.map(String) : [];
  if (!ids.length || ids.length > 200) return res.status(400).json({ error: 'Choisis entre 1 et 200 clients' });
  const { getMenu } = require('../data/store');
  const menu = getMenu();
  const sections = PERIODS.map(per => ({ id: per.id, label: per.label, hours: per.hours, dishes: menu.filter(d => d.period === per.id) })).filter(sec => sec.dishes.length);
  const total = sections.reduce((n, sec) => n + sec.dishes.length, 0);
  if (!sections.length) return res.status(409).json({ error: 'Aucun plat au menu cette semaine' });
  const results = [];
  for (const id of ids) {
    const u = users.find(x => x.id === id);
    if (!u?.email) { results.push({ id, ok: false, error: 'Client introuvable' }); continue; }
    const r = await sendEmail({ to: u.email, subject: 'Le menu WAYI de la semaine', html: mails.weeklyMenu({ name: u.name, sections, total }) });
    results.push({ id, email: u.email, ok: !!r?.success });
  }
  res.json({ sent: results.filter(r => r.ok).length, results });
});

// POST /api/admin/clients/announce { title, body, clientIds? | all: true } : message WAYI dans l'espace des clients
// (boite de notifications du compte + notification du navigateur ou de l'appli quand elle est activee)
router.post('/clients/announce', auth, adminAuth, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 80);
  const body = String(req.body?.body || '').trim().slice(0, 400);
  if (!title || !body) return res.status(400).json({ error: 'Titre et message requis' });
  const list = Array.isArray(req.body?.clientIds) ? users.filter(u => req.body.clientIds.map(String).includes(u.id)) : (req.body?.all ? users.slice() : []);
  if (!list.length) return res.status(400).json({ error: 'Aucun client' });
  const { pushTo } = require('../services/push');
  let withPush = 0;
  for (const u of list) {
    if ((u.webPushSubs || []).length || (u.fcmTokens || []).length) withPush++;
    try { await pushTo(u, { title, body, data: { type: 'announce' } }); } catch (_) { /* on continue */ }
  }
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') persistToDatabase(); } catch (_) {}
  res.json({ total: list.length, withPush });
});

// POST /api/admin/announce { target: 'merchants' | 'drivers', title, body } : message WAYI dans l'espace
// des restaurants ou des livreurs (boite de notifications + notification du telephone quand elle est activee)
router.post('/announce', auth, adminAuth, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 80);
  const body = String(req.body?.body || '').trim().slice(0, 400);
  const target = req.body?.target;
  if (!title || !body) return res.status(400).json({ error: 'Titre et message requis' });
  const list = target === 'merchants' ? merchants.slice() : target === 'drivers' ? drivers.slice() : null;
  if (!list) return res.status(400).json({ error: "target doit etre 'merchants' ou 'drivers'" });
  const { pushTo } = require('../services/push');
  let withPush = 0;
  for (const a of list) {
    if ((a.webPushSubs || []).length || (a.fcmTokens || []).length) withPush++;
    try { await pushTo(a, { title, body, data: { type: 'announce' } }); } catch (_) { /* on continue */ }
  }
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') persistToDatabase(); } catch (_) {}
  res.json({ total: list.length, withPush, names: list.map(a => a.name || a.restaurantName || '') });
});

// POST /api/admin/clients/feast-mail { all: true, dishIds: [...], pitches: {...}, testEmail? } : e-mail festif du dimanche
router.post('/clients/feast-mail', auth, adminAuth, async (req, res) => {
  const { getMenu } = require('../data/store');
  const menu = getMenu({});
  const ids = Array.isArray(req.body?.dishIds) ? req.body.dishIds.map(String) : [];
  const pitches = req.body?.pitches || {};
  const dishes = ids.map(id => menu.find(d => d.id === id)).filter(Boolean).map(d => ({ name: d.name, price: d.price, image: d.image, pitch: pitches[d.id] || '' }));
  if (!dishes.length) return res.status(400).json({ error: 'Plats introuvables' });
  let list = req.body?.testEmail ? [{ email: String(req.body.testEmail), name: 'WAYI' }] : (req.body?.all ? users.slice() : []);
  list = list.filter(u => u?.email && !/@wayibenin\.com$/i.test(u.email));
  if (!list.length) return res.status(400).json({ error: 'Aucun destinataire' });
  let sent = 0;
  for (const u of list) {
    const r = await sendEmail({ to: u.email, subject: "Dernier dimanche de l'année : on t'apporte le déjeuner", html: mails.sundayFeast({ name: u.name, dishes }) });
    if (r?.success) sent++;
  }
  res.json({ total: list.length, sent });
});

// POST /api/admin/clients/new-year-mail { lunchIds: [...], dinnerIds: [...], pitches: {...}, all?: true, testEmail? }
router.post('/clients/new-year-mail', auth, adminAuth, async (req, res) => {
  const { getMenu } = require('../data/store');
  const menu = getMenu({});
  const pitches = req.body?.pitches || {};
  const pick = (ids) => (Array.isArray(ids) ? ids : []).map(String).map(id => menu.find(d => d.id === id)).filter(Boolean).map(d => ({ name: d.name, price: d.price, image: d.image, pitch: pitches[d.id] || '' }));
  const lunch = pick(req.body?.lunchIds), dinner = pick(req.body?.dinnerIds);
  if (!lunch.length && !dinner.length) return res.status(400).json({ error: 'Plats introuvables' });
  let list = req.body?.testEmail ? [{ email: String(req.body.testEmail), name: 'WAYI' }] : (req.body?.all ? users.slice() : []);
  list = list.filter(u => u?.email && (req.body?.testEmail || !/@wayibenin\.com$/i.test(u.email)));
  if (!list.length) return res.status(400).json({ error: 'Aucun destinataire' });
  let sent = 0;
  for (const u of list) {
    const r = await sendEmail({ to: u.email, subject: "Dernier jour de l'année : on t'apporte le déjeuner et le dîner", html: mails.newYearFeast({ name: u.name, lunch, dinner }) });
    if (r?.success) sent++;
  }
  res.json({ total: list.length, sent });
});

// POST /api/admin/greeting-mail { target: 'clients' | 'merchants', subject, message, imageData (base64 jpg/png), ext, testEmail? }
// Carte de voeux ou affiche : l'image est enregistree sur le serveur et montree dans l'e-mail (et jointe)
router.post('/greeting-mail', auth, adminAuth, async (req, res) => {
  const fs = require('fs'), path = require('path');
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const message = String(req.body?.message || '').trim().slice(0, 800);
  const ext = req.body?.ext === 'png' ? 'png' : 'jpg';
  const b64 = String(req.body?.imageData || '');
  if (!subject || !b64) return res.status(400).json({ error: 'Objet et image requis' });
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 1000 || buf.length > 8 * 1024 * 1024) return res.status(400).json({ error: 'Image invalide' });
  const dir = path.join(__dirname, '..', 'uploads', 'annonces'); fs.mkdirSync(dir, { recursive: true });
  const name = `annonce-${Date.now()}.${ext}`; fs.writeFileSync(path.join(dir, name), buf);
  const url = `https://api.wayibenin.com/uploads/annonces/${name}`;
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let list;
  if (req.body?.testEmail) list = [{ email: String(req.body.testEmail), name: '' }];
  else if (req.body?.target === 'merchants') list = merchants.map(m => ({ email: m.email, name: m.name }));
  else if (req.body?.target === 'clients') list = users.map(u => ({ email: u.email, name: u.name }));
  else return res.status(400).json({ error: "target doit etre 'clients' ou 'merchants'" });
  list = list.filter(u => u.email && (req.body?.testEmail || !/@wayibenin\.com$/i.test(u.email)));
  const seen = new Set(); list = list.filter(u => { const k = u.email.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  let sent = 0;
  for (const u of list) {
    const first = esc(String(u.name || '').split(' ')[0] || '');
    const html = `${first ? `<p>Bonjour ${first},</p>` : ''}${message ? `<p>${esc(message)}</p>` : ''}<p style="margin:16px 0"><img src="${url}" alt="${esc(subject)}" width="540" style="display:block;width:100%;max-width:540px;height:auto;border-radius:12px"></p><p>L'équipe WAYI</p>`;
    const r = await sendEmail({ to: u.email, subject, html, attachments: [{ filename: `WAYI-${name}`, content: buf }] });
    if (r?.success) sent++;
  }
  res.json({ total: list.length, sent, url });
});

// POST /api/admin/clients/channel-mail { clientIds?: [...], all?: true } : invite les clients à suivre la chaîne WhatsApp WAYI
router.post('/clients/channel-mail', auth, adminAuth, async (req, res) => {
  let list = Array.isArray(req.body?.clientIds) ? users.filter(u => req.body.clientIds.map(String).includes(u.id)) : (req.body?.all ? users.slice() : []);
  list = list.filter(u => u?.email && !/@wayibenin\.com$/i.test(u.email));
  if (!list.length || list.length > 500) return res.status(400).json({ error: 'Aucun client à contacter' });
  const results = [];
  for (const u of list) {
    const r = await sendEmail({ to: u.email, subject: 'WAYI a sa chaîne WhatsApp : abonne-toi', html: mails.channelInvite({ name: u.name }) });
    results.push({ id: u.id, ok: !!r?.success });
  }
  res.json({ total: list.length, sent: results.filter(r => r.ok).length });
});

// POST /api/admin/restaurants/:id/approve { force?, to? }
// Valide le restaurant (evenement restaurant.approved) : genere son affiche WAYI
// (template + logo, nom, plats actifs avec photos et prix), l'enregistre dans sa fiche
// et l'envoie par e-mail au restaurant, une seule fois (force: true pour renvoyer).
async function approveRestaurant(r, { force = false, to: toIn = '', update = false } = {}) {
  const m = merchants.find(x => x.restaurantId === r.id);
  const to = String(toIn || m?.email || '').trim();
  const persist = () => { try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') persistToDatabase(); } catch (_) {} };
  if (!r.approvedAt) r.approvedAt = new Date().toISOString();

  // Logo obligatoire : generation bloquee, on le demande au restaurant (une seule fois)
  if (!r.logo) {
    let asked = false;
    if (to && (!r.logoRequestedAt || force)) {
      const e = await sendEmail({ to, subject: `Votre logo pour l'affiche ${r.name} x WAYI`, html: mails.restaurantLogoNeeded({ name: m?.name || r.name, restaurant: r.name }) });
      if (e?.success) { r.logoRequestedAt = new Date().toISOString(); asked = true; }
    }
    persist();
    return { status: 409, body: { error: "Logo du restaurant manquant : l'affiche n'est pas générée.", logoRequested: asked || !!r.logoRequestedAt } };
  }

  // Deja envoyee : pas de renvoi automatique (modification du profil, etc.)
  if (r.poster?.sentAt && !force) return { status: 200, body: { poster: r.poster, alreadySent: true, message: "Affiche déjà envoyée. Utilise « Renvoyer » pour l'envoyer à nouveau." } };

  const { rotationFor } = require('../data/store');
  const online = rotationFor(r);
  const mine = dishes.filter(d => d.restaurantId === r.id && d.available !== false)
    .sort((a, b) => (online.has(b.id) ? 1 : 0) - (online.has(a.id) ? 1 : 0));
  let out;
  try {
    const { generatePoster, savePoster } = require('../services/poster');
    out = await generatePoster(r, mine);
    savePoster(r, out);
  } catch (err) {
    if (err.code === 'NO_LOGO') return { status: 409, body: { error: "Le logo du restaurant est illisible : remplace-le par une image nette." } };
    console.error('[Affiche]', err);
    return { status: 500, body: { error: "Génération de l'affiche impossible pour le moment." } };
  }
  let sent = false;
  if (to) {
    const safe = String(r.name || 'restaurant').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'restaurant';
    const e = await sendEmail({
      to, subject: update ? `Votre affiche ${r.name} x WAYI est mise à jour` : `Bienvenue sur WAYI : votre affiche ${r.name} est prête`,
      html: mails.restaurantPoster({ name: m?.name || '', restaurant: r.name, png: r.poster.png, pdf: r.poster.pdf }),
      attachments: [
        { filename: `Affiche-${safe}-WAYI.png`, content: out.png, contentType: 'image/png' },
        { filename: `Affiche-${safe}-WAYI.pdf`, content: out.pdf, contentType: 'application/pdf' },
      ],
    });
    sent = !!e?.success;
    if (sent) r.poster = { ...r.poster, sentAt: new Date().toISOString(), sentTo: to };
  }
  persist();
  return { status: 200, body: { poster: r.poster, sent, dishesUsed: out.dishes.length, message: sent ? `Affiche envoyée à ${to}` : "Affiche générée (pas d'e-mail envoyé)" } };
}

// Nouvelle photo de plat sur un restaurant valide : l'affiche est (re)generee et envoyee,
// seulement si ce plat n'y figure pas encore et qu'il reste de la place (4 plats maximum).
// Regroupe les ajouts faits a la suite (2 minutes) : un seul e-mail.
const posterTimers = new Map();
function posterOnDishPhoto(restaurantId, dishId) {
  const r = restaurants.find(x => x.id === restaurantId);
  if (!r || !r.approvedAt || !r.logo) return;
  const nm = (id) => String(dishes.find(d => d.id === id)?.name || '').trim().toLowerCase();
  const onPoster = (r.poster?.dishes || []).map(nm);
  if (r.poster?.sentAt && (onPoster.includes(nm(dishId)) || onPoster.length >= 4)) return;
  clearTimeout(posterTimers.get(r.id));
  posterTimers.set(r.id, setTimeout(() => {
    posterTimers.delete(r.id);
    const sent = !!r.poster?.sentAt;
    approveRestaurant(r, { force: sent, update: sent }).catch(() => {});
  }, 2 * 60 * 1000));
}

router.post('/restaurants/:id/approve', auth, adminAuth, async (req, res) => {
  const r = restaurants.find(x => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'Restaurant introuvable' });
  const out = await approveRestaurant(r, { force: !!req.body?.force, to: req.body?.to });
  res.status(out.status).json(out.body);
});

// GET /api/admin/restaurants/:id/poster : derniere affiche enregistree dans la fiche
router.get('/restaurants/:id/poster', auth, adminAuth, (req, res) => {
  const r = restaurants.find(x => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'Restaurant introuvable' });
  res.json({ poster: r.poster || null, approvedAt: r.approvedAt || null, logo: !!r.logo });
});

// POST /api/admin/clients/push-mail { clientIds?: [...], all?: true, testEmail? } : rappelle aux clients d'activer leurs notifications
router.post('/clients/push-mail', auth, adminAuth, async (req, res) => {
  const subject = 'Active tes notifications WAYI pour ne rien rater';
  if (req.body?.testEmail) {
    const r = await sendEmail({ to: String(req.body.testEmail), subject, html: mails.welcomeClient({ name: 'Hortice', existing: true }) });
    return res.json({ total: 1, sent: r?.success ? 1 : 0 });
  }
  let list = Array.isArray(req.body?.clientIds) ? users.filter(u => req.body.clientIds.map(String).includes(u.id)) : (req.body?.all ? users.slice() : []);
  list = list.filter(u => u?.email && !/@wayibenin\.com$/i.test(u.email));
  if (!list.length || list.length > 500) return res.status(400).json({ error: 'Aucun client à contacter' });
  const results = [];
  for (const u of list) {
    const r = await sendEmail({ to: u.email, subject, html: mails.welcomeClient({ name: u.name, existing: true }) });
    results.push({ id: u.id, ok: !!r?.success });
  }
  res.json({ total: list.length, sent: results.filter(r => r.ok).length });
});

// POST /api/admin/clients — l'équipe crée un compte client pour quelqu'un.
// Mot de passe temporaire généré ici et envoyé par e-mail au client.
router.post('/clients', auth, adminAuth, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const phone = String(req.body?.phone || '').replace(/\s+/g, ' ').trim();
  if (!name || !email || !phone) return res.status(400).json({ error: 'Nom, e-mail et téléphone requis' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'E-mail invalide' });
  if (users.some(u => String(u.email || '').toLowerCase() === email)) return res.status(409).json({ error: 'Un compte client existe déjà avec cet e-mail' });
  const tempPassword = Math.random().toString(36).slice(-8) + Math.random().toString(36).slice(-2).toUpperCase();
  const user = {
    id: uuidv4(), name, phone, email,
    password: await bcrypt.hash(tempPassword, 10), avatar: name[0].toUpperCase(),
    city: 'Abomey-Calavi', addresses: [], favoriteDishes: [],
    location: { lat: 6.3725, lng: 2.3838, zone: 'Abomey-Calavi' },
    emailVerified: true, loyaltyPoints: 0, ordersCount: 0, savedTotal: 0,
    wayiPlus: { count: 0, target: 10, active: false },
    createdBy: 'admin', createdAt: new Date().toISOString(),
  };
  users.push(user);
  const emailResult = await sendEmail({
    to: email,
    subject: 'Bienvenue chez WAYI, ton compte client',
    html: mails.welcomeAccount({ name, role: 'client', email, password: tempPassword, url: 'https://www.wayibenin.com', extra: 'Connecte-toi, puis touche « Activer » sur le message des notifications et réponds « Autoriser » : tu seras prévenu à chaque étape de ta commande et de nos nouveautés. Pour choisir ton propre mot de passe, utilise « Mot de passe oublié » sur la page de connexion.' }),
  }).catch(() => null);
  const emailFailed = !emailResult?.success;
  res.status(201).json({
    client: { id: user.id, name, email, phone },
    message: 'Client créé',
    emailSimulated: !!emailResult?.simulated || emailFailed,
    devPassword: emailFailed || (emailResult?.simulated && process.env.NODE_ENV !== 'production') ? tempPassword : undefined,
  });
});

// GET /api/admin/clients?q= — recherche de comptes clients (nom, e-mail, téléphone)
router.get('/clients', auth, adminAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const list = users.filter(u => !q
    || String(u.name || '').toLowerCase().includes(q)
    || String(u.email || '').toLowerCase().includes(q)
    || (digits.length >= 6 && String(u.phone || '').replace(/\D/g, '').includes(digits)));
  res.json({ clients: list.slice(0, 50).map(u => ({
    id: u.id, name: u.name, email: u.email, phone: u.phone, createdAt: u.createdAt,
    createdBy: u.createdBy || 'inscription', ordersCount: orders.filter(o => o.userId === u.id).length,
  })) });
});

// DELETE /api/admin/clients/:id — supprime un compte client sans commande
router.delete('/clients/:id', auth, adminAuth, async (req, res) => {
  const idx = users.findIndex(u => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Client introuvable' });
  if (orders.some(o => o.userId === users[idx].id)) return res.status(409).json({ error: 'Ce client a déjà des commandes : suppression refusée.' });
  const [removed] = users.splice(idx, 1);
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') await persistToDatabase(); } catch (_) {}
  res.json({ message: 'Compte client supprimé', id: removed.id, email: removed.email });
});

// DELETE /api/admin/drivers/:id — supprime un compte livreur sans course en cours
router.delete('/drivers/:id', auth, adminAuth, async (req, res) => {
  const idx = drivers.findIndex(d => d.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Livreur introuvable' });
  const busy = orders.some(o => o.driverId === drivers[idx].id && !['delivered', 'cancelled', 'refused'].includes(o.status));
  if (busy) return res.status(409).json({ error: 'Ce livreur a une course en cours : suppression refusée.' });
  const [removed] = drivers.splice(idx, 1);
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') await persistToDatabase(); } catch (_) {}
  res.json({ message: 'Compte livreur supprimé', id: removed.id, email: removed.email });
});

// GET /api/admin/drivers — supervision des livreurs
router.get('/drivers', auth, adminAuth, (req, res) => {
  const safe = drivers.map(({ password, fcmTokens, ...d }) => d);
  res.json({ drivers: safe, total: safe.length });
});

// GET /api/admin/drivers/performance — temps moyen de livraison + benchmark
router.get('/drivers/performance', auth, adminAuth, (req, res) => {
  res.json({
    globalAvgDeliveryMinutes: (() => { const v = getGlobalAvgDeliveryMinutes(); return v !== null ? Math.round(v) : null; })(),
    benchmarks: PERFORMANCE_BENCHMARKS,
    drivers: getDriverPerformance().map(p => { const dr = drivers.find(x => x.id === p.id); return { ...p, momo: dr?.momo || null, balance: dr ? require('../services/payment/driverLedger').balanceOf(dr) : 0 }; }).sort((a, b) => (b.underperforming - a.underperforming) || (b.avgDeliveryMinutes || 0) - (a.avgDeliveryMinutes || 0)),
  });
});

// POST /api/admin/drivers/:id/solder — point de fin de journee : compte du livreur remis a zero
router.post('/drivers/:id/solder', auth, adminAuth, (req, res) => {
  const ledger = require('../services/payment/driverLedger');
  const driver = drivers.find(d => d.id === req.params.id);
  if (!driver) return res.status(404).json({ error: 'Livreur introuvable' });
  const ligne = ledger.settle(driver, req.admin?.name || 'Admin WAYI', (req.body?.note || '').slice(0, 120));
  if (!ligne) return res.json({ message: 'Compte déjà à zéro', balance: 0 });
  res.json({ message: 'Compte du livreur soldé', ligne, balance: ledger.balanceOf(driver) });
});

// GET /api/admin/drivers/:id/compte — historique du compte d'un livreur
router.get('/drivers/:id/compte', auth, adminAuth, (req, res) => {
  const ledger = require('../services/payment/driverLedger');
  const driver = drivers.find(d => d.id === req.params.id);
  if (!driver) return res.status(404).json({ error: 'Livreur introuvable' });
  res.json({ momo: driver.momo || null, ...ledger.summary(driver) });
});

// PUT /api/admin/drivers/:id/suspend — exclure un livreur sous-performant (ne reçoit plus de commandes)
router.put('/drivers/:id/suspend', auth, adminAuth, (req, res) => {
  const driver = drivers.find(d => d.id === req.params.id);
  if (!driver) return res.status(404).json({ error: 'Livreur introuvable' });
  driver.suspended = true;
  if (driver.status === 'available') driver.status = 'offline';
  res.json({ message: `${driver.name} a été suspendu`, driver });
});

// PUT /api/admin/drivers/:id/reactivate
router.put('/drivers/:id/reactivate', auth, adminAuth, (req, res) => {
  const driver = drivers.find(d => d.id === req.params.id);
  if (!driver) return res.status(404).json({ error: 'Livreur introuvable' });
  const wasPending = !!driver.pendingApproval;
  driver.suspended = false;
  driver.pendingApproval = false;
  res.json({ message: wasPending ? `${driver.name} est validé et peut recevoir des courses` : `${driver.name} a été réactivé`, driver });
});

// POST /api/admin/merchants — créer le compte d'un restaurant partenaire
// (crée à la fois le restaurant et son compte de connexion, avec e-mail de bienvenue)
router.post('/merchants', auth, adminAuth, async (req, res) => {
  const { restaurantName, tagline, icon, zone, lat, lng, contactName, email, phone, restaurantId } = req.body;
  // Restaurant deja present sur la plateforme (ex. Guedalia) : on lui cree seulement son compte
  const existing = restaurantId ? restaurants.find(r => r.id === restaurantId) : null;
  if (restaurantId && !existing) return res.status(404).json({ error: 'Restaurant introuvable' });
  if (existing && merchants.some(m => m.restaurantId === existing.id)) return res.status(409).json({ error: 'Ce restaurant a deja un compte' });
  if (!existing && (!restaurantName || lat === undefined || lng === undefined)) {
    return res.status(400).json({ error: 'restaurantName, lat et lng requis' });
  }
  if (!contactName || !email) return res.status(400).json({ error: 'contactName et e-mail requis' });
  if (merchants.find(m => m.email === email)) return res.status(409).json({ error: 'Cet e-mail est déjà utilisé' });

  // 1. Le restaurant lui-même (fiche publique : nom, position, menu à venir)
  const restaurant = existing || addRestaurant({
    name: restaurantName, tagline: tagline || '', icon: icon || 'utensils',
    zone: zone || '', lat, lng, verified: false,
  });

  // 2. Le compte de connexion du restaurant, avec mot de passe temporaire envoyé par e-mail
  const tempPassword = Math.random().toString(36).slice(-8) + Math.random().toString(36).slice(-2).toUpperCase();
  const hashed = await bcrypt.hash(tempPassword, 10);
  const merchant = {
    id: uuidv4(), role: 'merchant', restaurantId: restaurant.id,
    name: contactName, email, phone: phone || null, password: hashed,
    subscription: { plan: 'free', monthlyFee: 0, active: true },
    stats: { monthlyOrders: 0, monthlyRevenue: 0, totalOrders: 0, totalRevenue: 0 },
    createdAt: new Date().toISOString(),
  };
  // Formule choisie a la creation (Ahovi, Ahossi, Aholou) : abonnement et priorite d'affichage
  const planCfg = req.body.plan && PLATFORM_CONFIG.subscriptionPlans?.[req.body.plan];
  if (planCfg) {
    merchant.subscription = { plan: req.body.plan, monthlyFee: planCfg.price, active: true, since: new Date().toISOString() };
    restaurant.priorityScore = ({ 1: 60, 2: 70, 3: 80 })[planCfg.priority] ?? restaurant.priorityScore;
  }
  merchants.push(merchant);
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') persistToDatabase(); } catch (_) {}

  // Identifiants remis a la main par l'equipe (pas d'e-mail envoye)
  if (req.body.noEmail) {
    const { password: _p, inbox: _i, fcmTokens: _f, ...safeM } = merchant;
    return res.status(201).json({ restaurant, merchant: safeM, message: 'Restaurant et compte créés', login: { url: 'https://admin.wayibenin.com', email, password: tempPassword } });
  }

  const emailResult = await sendEmail({
    to: email,
    subject: 'Bienvenue chez WAYI, ton compte restaurant',
    html: mails.welcomeAccount({ name: contactName, role: `restaurant de ${restaurant.name}`, email, password: tempPassword, url: 'https://admin.wayibenin.com', extra: 'Une fois connecté, tu pourras gérer ton menu, tes prix et recevoir tes commandes.' }),
  });
  const emailFailed = !emailResult?.success;

  const { password: _, inbox: _inbox, fcmTokens: _fcm, ...safeMerchant } = merchant;
  res.status(201).json({
    restaurant, merchant: safeMerchant,
    message: 'Restaurant et compte créés',
    emailSimulated: !!emailResult?.simulated || emailFailed,
    devPassword: (emailFailed || (emailResult?.simulated && process.env.NODE_ENV !== 'production')) ? tempPassword : undefined,
  });
});

// GET /api/admin/merchants — supervision des comptes restaurateurs
router.get('/merchants', auth, adminAuth, (req, res) => {
  const safe = merchants.map(({ password, inbox, fcmTokens, ...m }) => m);
  res.json({ merchants: safe, total: safe.length });
});

// ── Telemarketing : outil d'appels pour l'équipe WAYI ─────────────────────

// GET /api/admin/telemarketing/targets?type=client|restaurant&segment=...
// ─── Ambassadrices : codes promo et suivi des inscriptions / commandes ───
function ambassadorStats(a) {
  const { users, orders } = require('../data/store');
  const code = a.code;
  const people = users.filter(u => String(u.promo?.code || '').toUpperCase() === code).map(u => {
    const mine = orders.filter(o => o.userId === u.id && o.status !== 'cancelled');
    const batches = new Set(mine.map(o => o.batchId || o.id));
    const withCode = mine.filter(o => String(o.promoCode || '').toUpperCase() === code);
    return {
      id: u.id, name: u.name, phone: u.phone || '', email: u.email || '', createdAt: u.createdAt || u.promo?.addedAt || null,
      orders: batches.size, delivered: mine.filter(o => o.status === 'delivered').length,
      spent: mine.reduce((t, o) => t + (o.total || 0), 0),
      discount: withCode.reduce((t, o) => t + (o.discount || 0) + (o.deliveryDiscount || 0), 0),
      lastOrderAt: mine.map(o => o.createdAt).sort().pop() || null,
    };
  }).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
  const since = Date.now() - 24 * 3600 * 1000;
  return {
    ...a,
    signups: people.length,
    newToday: people.filter(p => p.createdAt && new Date(p.createdAt) > since).length,
    buyers: people.filter(p => p.orders > 0).length,
    orders: people.reduce((t, p) => t + p.orders, 0),
    revenue: people.reduce((t, p) => t + p.spent, 0),
    discount: people.reduce((t, p) => t + p.discount, 0),
    people,
  };
}

router.get('/ambassadors', auth, adminAuth, (req, res) => {
  const { ambassadorCodes } = require('../data/store');
  res.json({ ambassadors: ambassadorCodes.map(ambassadorStats) });
});

router.post('/ambassadors', auth, adminAuth, (req, res) => {
  const { ambassadorCodes } = require('../data/store');
  const PROMOS = require('../data/promos');
  const name = String(req.body?.name || '').trim().slice(0, 60);
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/\s+/g, '');
  const percent = Number(req.body?.percent ?? 15);
  if (name.length < 2) return res.status(400).json({ error: "Indique le nom de l'ambassadrice." });
  if (!/^[A-Z0-9]{4,20}$/.test(code)) return res.status(400).json({ error: 'Le code doit faire 4 à 20 lettres ou chiffres, sans espace ni tiret.' });
  if (!(percent >= 1 && percent <= 50)) return res.status(400).json({ error: 'La réduction doit être entre 1 et 50 %.' });
  if ([...PROMOS, ...ambassadorCodes].some(p => String(p.code).toUpperCase() === code)) return res.status(409).json({ error: 'Ce code existe déjà.' });
  const a = {
    code, name, phone: String(req.body?.phone || '').trim().slice(0, 30), email: String(req.body?.email || '').trim().slice(0, 120),
    type: 'ambassadrice', percent, deliveryPercent: percent, deliveryOrders: 3, maxDiscount: null,
    active: true, expiresAt: null, createdAt: new Date().toISOString(),
    label: `-${percent} % sur les plats de ta première commande et -${percent} % sur la livraison de tes 3 premières commandes`,
  };
  ambassadorCodes.push(a);
  res.status(201).json({ ambassador: ambassadorStats(a) });
});

router.put('/ambassadors/:code', auth, adminAuth, (req, res) => {
  const { ambassadorCodes } = require('../data/store');
  const a = ambassadorCodes.find(x => x.code === String(req.params.code).toUpperCase());
  if (!a) return res.status(404).json({ error: 'Code introuvable' });
  if (typeof req.body?.active === 'boolean') a.active = req.body.active;
  res.json({ ambassador: ambassadorStats(a) });
});

router.get('/telemarketing/targets', auth, adminAuth, (req, res) => {
  const type = req.query.type === 'restaurant' ? 'restaurant' : 'client';
  const segment = req.query.segment || '';
  if (segment && !telemarketing.SEGMENTS[type][segment]) return res.status(400).json({ error: 'Segment inconnu' });

  const all = telemarketing.buildTargets(type, { includeDoNotCall: req.query.includeDoNotCall === 'true' });
  const targets = telemarketing.withSegmentScript(type, segment, all);
  res.json({
    type, segment, targets, total: targets.length,
    segments: telemarketing.segmentCounts(type, all),
    outcomes: Object.entries(telemarketing.OUTCOMES).map(([key, o]) => ({ key, label: o.label })),
    stats: telemarketing.stats(),
  });
});

// GET /api/admin/telemarketing/calls?targetId=... — historique des appels d'une personne
router.get('/telemarketing/calls', auth, adminAuth, (req, res) => {
  const { targetId } = req.query;
  if (!targetId) return res.status(400).json({ error: 'targetId requis' });
  const calls = callLogs.filter(c => c.targetId === targetId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 50);
  res.json({ calls });
});

// POST /api/admin/telemarketing/calls — enregistrer le résultat d'un appel
router.post('/telemarketing/calls', auth, adminAuth, (req, res) => {
  const { targetType, targetId, outcome, note, callbackAt } = req.body;
  if (!['client', 'restaurant'].includes(targetType)) return res.status(400).json({ error: 'targetType invalide' });
  if (!telemarketing.OUTCOMES[outcome]) return res.status(400).json({ error: 'Résultat d\'appel invalide' });
  if (note && String(note).length > 1000) return res.status(400).json({ error: 'Note trop longue (1000 caractères maximum)' });

  let targetName;
  if (targetType === 'client') {
    const u = users.find(x => x.id === targetId);
    if (!u) return res.status(404).json({ error: 'Client introuvable' });
    targetName = u.name;
  } else {
    const m = merchants.find(x => x.id === targetId);
    if (!m) return res.status(404).json({ error: 'Restaurant introuvable' });
    targetName = restaurants.find(r => r.id === m.restaurantId)?.name || m.name;
  }

  let when = null;
  if (outcome === 'callback') {
    when = callbackAt ? new Date(callbackAt) : new Date(Date.now() + 24 * 60 * 60 * 1000); // par défaut : demain
    if (Number.isNaN(when.getTime())) return res.status(400).json({ error: 'Date de rappel invalide' });
  }

  const call = {
    id: uuidv4(), targetType, targetId, targetName,
    agentId: req.admin.id, agentName: req.admin.name || req.admin.email,
    outcome, note: note ? String(note).trim() : '', callbackAt: when ? when.toISOString() : null,
    createdAt: new Date().toISOString(),
  };
  callLogs.push(call);
  res.status(201).json({ call, stats: telemarketing.stats() });
});

module.exports = router;
module.exports.approveRestaurant = approveRestaurant;
module.exports.posterOnDishPhoto = posterOnDishPhoto;
