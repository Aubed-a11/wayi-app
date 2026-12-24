// ============================================================
// WAYI : compte des livreurs (regles du contrat livreur, 24/12/2026)
//  - Le livreur garde 95 % des frais de livraison ; 5 % reviennent a WAYI.
//  - Course payee en especes : le livreur a encaisse l'argent, il doit 5 % a WAYI
//    (ligne en negatif dans son historique).
//  - Course payee en ligne (sur le numero de WAYI ou du restaurant) : WAYI doit au
//    livreur ses frais de livraison moins 5 %. Le serveur tente un depot automatique
//    sur son numero MoMo (FedaPay) ; si le depot echoue, la somme reste due dans son compte.
//  - Chaque fin de journee, l'admin fait le point et solde le compte.
// Solde > 0 : WAYI doit au livreur. Solde < 0 : le livreur doit a WAYI.
// ============================================================
const { v4: uuidv4 } = require('uuid');

const PART_WAYI = 0.05;

function ledgerOf(driver) {
  if (!Array.isArray(driver.ledger)) driver.ledger = [];
  return driver.ledger;
}
function balanceOf(driver) {
  return ledgerOf(driver).reduce((s, e) => s + (Number(e.amount) || 0), 0);
}
function add(driver, entry) {
  const e = { id: uuidv4(), date: new Date().toISOString(), ...entry };
  ledgerOf(driver).unshift(e);
  if (driver.ledger.length > 500) driver.ledger.length = 500;
  return e;
}
function shares(order) {
  const fee = Math.round(Number(order.deliveryFee) || 0);
  const wayi = Math.round(fee * PART_WAYI);
  return { fee, wayi, net: fee - wayi };
}
// Gain du livreur sur une course (frais de livraison moins 5 %)
function driverGain(order) { return shares(order).net; }

// Appele quand le livreur marque la course livree
function recordDelivery(order, driver) {
  if (order.ledgerRecorded) return null;
  order.ledgerRecorded = true;
  const { fee, wayi, net } = shares(order);
  if (!fee) return null;
  const ref = order.orderNumber || order.id.slice(0, 8);
  if (order.paymentMethod === 'cash') {
    // Especes : le livreur a tout encaisse, il doit la part de WAYI
    const line = add(driver, { orderId: order.id, type: 'part_wayi', amount: -wayi,
      label: `Course ${ref} payée en espèces : 5 % dus à WAYI sur ${fee} F de frais de livraison` });
    // Code promo : le client a paye moins en especes, WAYI rembourse la remise au livreur
    const remise = (order.discount || 0) + (order.deliveryDiscount || 0);
    if (remise > 0) add(driver, { orderId: order.id, type: 'remise_client', amount: remise,
      label: `Course ${ref} : remise code promo ${order.promoCode || ''} rendue par WAYI (${remise} F)` });
    return line;
  }
  // Paiement en ligne : WAYI doit les frais au livreur, puis tente le depot automatique
  const due = add(driver, { orderId: order.id, type: 'frais_dus', amount: net,
    label: `Course ${ref} payée en ligne : frais de livraison dus par WAYI (${fee} F moins 5 %)` });
  payoutLater(driver, order, net);
  return due;
}

function payoutLater(driver, order, net) {
  if (!driver.momo || net <= 0) return;
  setImmediate(async () => {
    try {
      const { createFedapayPayout, hasFedapayKeys } = require('./fedapay');
      if (!hasFedapayKeys()) return;
      const r = await createFedapayPayout({ amount: net, phone: driver.momo, name: driver.name, email: driver.email,
        description: `Frais de livraison WAYI, course ${order.orderNumber || order.id.slice(0, 8)}` });
      if (r.success) {
        add(driver, { orderId: order.id, type: 'versement', amount: -net, payoutId: r.payoutId,
          label: `Versé automatiquement sur ton MoMo ${driver.momo}` });
        console.log(`[Livreurs] Depot automatique de ${net} F vers ${driver.name} : ok`);
      } else {
        console.log(`[Livreurs] Depot automatique impossible pour ${driver.name} (${r.error}) : somme gardee dans son compte`);
      }
    } catch (e) { console.log(`[Livreurs] Depot automatique impossible : ${e.message}`); }
  });
}

// Point de fin de journee fait par l'admin : remet le compte a zero
function settle(driver, by = 'Admin WAYI', note = '') {
  const bal = balanceOf(driver);
  if (!bal) return null;
  return add(driver, { type: 'reglement', amount: -bal,
    label: bal > 0 ? `Point du jour : WAYI t'a versé ${bal} F${note ? ` (${note})` : ''}` : `Point du jour : tu as reversé ${-bal} F à WAYI${note ? ` (${note})` : ''}`, by });
}

function summary(driver) {
  const ledger = ledgerOf(driver);
  return { balance: balanceOf(driver), entries: ledger.slice(0, 100), partWayi: PART_WAYI };
}

module.exports = { PART_WAYI, recordDelivery, settle, summary, balanceOf, driverGain };
