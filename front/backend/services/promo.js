// Codes promo de bienvenue : plats de la 1re commande, livraison des N premieres
const PROMOS = require('../data/promos');
const { orders, ambassadorCodes } = require('../data/store');

const norm = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '');

/** Code valide aujourd'hui, ou null */
function findPromo(code) {
  const c = norm(code);
  if (!c) return null;
  const p = [...PROMOS, ...ambassadorCodes].find(x => norm(x.code) === c);
  if (!p || p.active === false) return null;
  if (p.expiresAt && new Date(p.expiresAt + 'T23:59:59') < new Date()) return null;
  return p;
}

/** Reduction a laquelle le client a droit maintenant, ou null.
 *  percent : sur les plats, premiere commande seulement.
 *  deliveryPercent : sur les frais de livraison, tant qu'il a passe moins de deliveryOrders commandes.
 *  Une commande = un panier valide (plusieurs restaurants dans le meme panier comptent pour une). */
function welcomeDiscount(user) {
  if (!user?.promo?.code) return null;
  const p = findPromo(user.promo.code);
  const basePercent = p ? p.percent : user.promo.percent;
  const deliveryPercentBase = p ? (p.deliveryPercent || 0) : (user.promo.deliveryPercent || 0);
  const deliveryOrders = p ? (p.deliveryOrders || 0) : (user.promo.deliveryOrders || 0);
  const done = new Set(orders.filter(o => o.userId === user.id && o.status !== 'cancelled').map(o => o.batchId || o.id)).size;
  const percent = done === 0 ? (basePercent || 0) : 0;
  const deliveryPercent = done < deliveryOrders ? deliveryPercentBase : 0;
  if (!percent && !deliveryPercent) return null;
  const parts = [];
  if (percent) parts.push(`-${percent} % sur les plats (1re commande)`);
  if (deliveryPercent) parts.push(`-${deliveryPercent} % sur la livraison (commande ${done + 1} sur ${deliveryOrders})`);
  return { code: user.promo.code, percent, deliveryPercent, maxDiscount: p?.maxDiscount ?? null, label: parts.join(' et ') };
}

/** Montant de la reduction sur un sous-total (plats uniquement) */
function discountAmount(promo, subtotal) {
  if (!promo || !promo.percent) return 0;
  let d = Math.round((subtotal * promo.percent) / 100);
  if (promo.maxDiscount) d = Math.min(d, promo.maxDiscount);
  return Math.max(0, Math.min(d, subtotal));
}

/** Montant de la reduction sur les frais de livraison */
function deliveryDiscountAmount(promo, fee) {
  if (!promo || !promo.deliveryPercent || !fee) return 0;
  return Math.max(0, Math.min(fee, Math.round((fee * promo.deliveryPercent) / 100)));
}

module.exports = { findPromo, welcomeDiscount, discountAmount, deliveryDiscountAmount, normPromo: norm };
