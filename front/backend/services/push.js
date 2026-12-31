// ============================================================
// WAYI - Notifications (boite interne, sans service exterieur)
// Chaque notification est rangee dans la boite du compte (account.inbox),
// sauvegardee avec le reste dans la base du serveur. L'appli la consulte
// regulierement et affiche une notification sur le telephone :
//   restaurant : nouvelle commande
//   livreur    : nouvelle course proposee
//   client     : commande acceptee, en route, livree, annulee
// Firebase reste possible en option (FIREBASE_* dans .env) mais n'est plus necessaire.
// ============================================================
const { users, drivers, merchants, admins, orders } = require('../data/store');
const { sendPushNotification } = require('./notifications');

const MAX_TOKENS = 5;
const MAX_INBOX = 50;
let seq = 0;

function addToInbox(account, { title, body, data = {} }) {
  if (!account) return null;
  const n = {
    id: `${Date.now()}-${++seq}`,
    at: Date.now(),
    title: String(title || ''),
    body: String(body || ''),
    type: String(data.type || ''),
    orderId: data.orderId ? String(data.orderId) : null,
  };
  account.inbox = [n, ...(Array.isArray(account.inbox) ? account.inbox : [])].slice(0, MAX_INBOX);
  return n;
}

function inboxSince(account, since) {
  const t = Number(since) || 0;
  return (Array.isArray(account?.inbox) ? account.inbox : []).filter(n => n.at > t).sort((a, b) => a.at - b.at);
}

function accountFor(user) {
  if (!user) return null;
  if (user.role === 'driver') return drivers.find(d => d.id === user.id);
  if (user.role === 'merchant') return merchants.find(m => m.id === user.id);
  if (user.role === 'admin') return admins.find(a => a.id === user.id);
  return users.find(u => u.id === user.id);
}

function registerToken(account, token) {
  const t = String(token || '').trim();
  if (!account || t.length < 20 || t.length > 4096) return false;
  // Un meme telephone ne doit recevoir les alertes que du dernier compte connecte
  for (const list of [users, drivers, merchants, admins]) {
    list.forEach(a => { if (a !== account && Array.isArray(a.fcmTokens)) a.fcmTokens = a.fcmTokens.filter(x => x !== t); });
  }
  account.fcmTokens = [t, ...(account.fcmTokens || []).filter(x => x !== t)].slice(0, MAX_TOKENS);
  return true;
}

function removeToken(account, token) {
  if (!account?.fcmTokens) return;
  account.fcmTokens = account.fcmTokens.filter(x => x !== token);
}

// Lien a ouvrir quand on touche la notification du navigateur
function urlFor(account, data) {
  if (drivers.includes(account)) return 'https://driver.wayibenin.com/';
  if (merchants.includes(account)) return 'https://admin.wayibenin.com/';
  if (admins.includes(account)) return 'https://admin.wayibenin.com/';
  return 'https://www.wayibenin.com/';
}

async function pushTo(account, { title, body, data = {} }) {
  addToInbox(account, { title, body, data });
  try { require('./webpush').sendToAccount(account, { title, body, url: urlFor(account, data), tag: data.orderId ? `${data.type}-${data.orderId}` : data.type, data }).catch(() => {}); } catch { /* jamais bloquant */ }
  const tokens = account?.fcmTokens || [];
  if (!tokens.length) return 0;
  const strData = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v ?? '')]));
  let sent = 0;
  for (const token of [...tokens]) {
    try {
      const r = await sendPushNotification({ token, title, body, data: strData });
      if (r?.success) sent++;
      else if (/not-registered|invalid-registration|invalid-argument/i.test(String(r?.error || ''))) removeToken(account, token);
    } catch { /* un echec ne bloque jamais la commande */ }
  }
  return sent;
}

// Sans attendre : une notification ne doit jamais ralentir une action
const fire = (p) => { Promise.resolve(p).catch(() => {}); };

// Numero WhatsApp au format international (Benin) : "01 96 02 30 78" -> "2290196023078"
function waNumber(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('229')) return d;
  if (d.length === 10 && d.startsWith('01')) return '229' + d;
  if (d.length === 8) return '22901' + d;
  return d;
}
function restaurantOf(order) {
  try { return require('../data/store').restaurants.find(r => r.id === order.restaurantId) || null; } catch { return null; }
}
const waReady = () => !!(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
const fmt = (n) => Number(n || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');

function newOrderToRestaurant(order) {
  const itemsTxt = (order.items || []).map(i => `${i.qty} x ${i.name}`).join(', ');
  const ms = merchants.filter(m => m.restaurantId === order.restaurantId);
  ms.forEach(m => fire(pushTo(m, {
    title: 'Nouvelle commande WAYI',
    body: `${itemsTxt.slice(0, 120)} · ouvre l'appli pour l'accepter`,
    data: { type: 'new_order', orderId: order.id },
  })));
  // E-mail et WhatsApp : ne demandent aucune autorisation sur le telephone
  const { sendEmail, sendWhatsApp } = require('./notifications');
  const resto = restaurantOf(order);
  const emails = [...new Set(ms.map(m => m.email).filter(Boolean))];
  const lines = (order.items || []).map(i => `<tr><td style="padding:4px 8px">${i.qty} x ${i.name}</td><td style="padding:4px 8px;text-align:right">${fmt((i.price || 0) * (i.qty || 1))} F</td></tr>`).join('');
  const html = `<p>Bonjour,</p><p><strong>Vous avez une nouvelle commande sur WAYI : ${order.id}.</strong></p>
    <table style="border-collapse:collapse;margin:8px 0">${lines}</table>
    <p>Total des plats : <strong>${fmt(order.subtotal || order.total)} FCFA</strong></p>
    <p>Ouvrez vite votre espace restaurant pour l'accepter : <a href="https://admin.wayibenin.com/">admin.wayibenin.com</a></p>
    <p>Pensez à garder votre espace ouvert et vos notifications activées.</p><p>L'équipe WAYI</p>`;
  emails.forEach(to => fire(sendEmail({ to, subject: `Nouvelle commande WAYI ${order.id}`, html })));
  const phones = [...new Set([...ms.map(m => m.phone), resto?.phone].map(waNumber).filter(Boolean))];
  const text = `WAYI : nouvelle commande ${order.id}\n${itemsTxt}\nTotal des plats : ${fmt(order.subtotal || order.total)} FCFA\n\nAcceptez-la vite sur admin.wayibenin.com`;
  if (waReady()) phones.forEach(to => fire(sendWhatsApp({ to, text, type: process.env.WHATSAPP_TEMPLATE_NEW_ORDER ? 'template' : 'text', templateName: 'wayi_new_order', templateData: { orderId: order.id, items: itemsTxt.slice(0, 200) } })));
}

function pingToDriver(driverId, order) {
  const d = drivers.find(x => x.id === driverId);
  if (!d) return;
  const gain = Math.round((order.deliveryFee || 0) * 0.8);
  fire(pushTo(d, {
    title: 'Nouvelle course WAYI',
    body: `${order.restaurantName} · gain ${gain} FCFA · accepte vite, elle expire`,
    data: { type: 'ping', orderId: order.id },
  }));
  const to = waNumber(d.phone);
  if (to && waReady()) {
    const { sendWhatsApp } = require('./notifications');
    fire(sendWhatsApp({ to, text: `WAYI : nouvelle course disponible\nGain : ${gain} FCFA\n\nOuvrez vite driver.wayibenin.com pour l'accepter, elle expire.`, type: process.env.WHATSAPP_TEMPLATE_NEW_COURSE ? 'template' : 'text', templateName: 'wayi_new_course', templateData: { gain: String(gain) } }));
  }
}

// Restaurant : livreur trouve, plat recupere, commande livree
function toRestaurant(order, kind) {
  const who = order.driver?.name || 'Le livreur';
  const msg = {
    driver_assigned: ['Livreur trouvé', `${who} vient chercher la commande ${order.id}. Prépare-la.`],
    picked_up: ['Commande récupérée', `${who} a récupéré la commande ${order.id} et part chez le client.`],
    delivered: ['Commande livrée', `La commande ${order.id} a bien été livrée au client.`],
  }[kind];
  if (!msg) return;
  merchants.filter(m => m.restaurantId === order.restaurantId).forEach(m => fire(pushTo(m, {
    title: msg[0], body: msg[1], data: { type: `restaurant_${kind}`, orderId: order.id },
  })));
}

// Client : un livreur a accepte sa commande
function driverAssignedToClient(order) {
  const user = users.find(u => u.id === order.userId);
  fire(pushTo(user, {
    title: 'Livreur trouvé',
    body: `${order.driver?.name || 'Un livreur'} va récupérer ta commande.`,
    data: { type: 'order_status', orderId: order.id, status: 'driver_assigned' },
  }));
}

const CLIENT_MESSAGES = {
  preparing: (o) => ['Ta commande est en préparation', 'Ta commande a été acceptée, elle est en préparation.'],
  on_the_way: (o) => ['Ton livreur est en route', `${o.driver?.name || 'Ton livreur'} arrive avec ta commande.`],
  delivered: () => ['Commande livrée', 'Bon appétit ! Pense à noter ta commande.'],
  cancelled: (o) => ['Commande annulée', 'Ta commande ne peut pas être honorée pour le moment.'],
};

function orderStatusToClient(orderId, status) {
  const order = orders.find(o => o.id === orderId);
  const make = CLIENT_MESSAGES[status];
  if (!order || !make || order._pushedStatus === status) return;
  order._pushedStatus = status;
  const user = users.find(u => u.id === order.userId);
  const [title, body] = make(order);
  fire(pushTo(user, { title, body, data: { type: 'order_status', orderId, status } }));
}

module.exports = { addToInbox, inboxSince, accountFor, registerToken, removeToken, pushTo, newOrderToRestaurant, pingToDriver, orderStatusToClient, toRestaurant, driverAssignedToClient };
