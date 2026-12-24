// ============================================================
// WAYI : paiement FedaPay (MTN MoMo, Moov Money, carte)
// Le serveur cree la transaction chez FedaPay et recoit un lien de paiement.
// Le client paie sur la page FedaPay, puis revient sur WAYI.
// La commande ne passe "payee" qu'apres verification aupres de FedaPay
// (statut "approved" et montant correct), jamais sur la seule parole du client.
//
// Reglages (.env du serveur) :
//   FEDAPAY_SECRET_KEY   cle secrete (sk_live_... ou sk_sandbox_...)
//   FEDAPAY_PUBLIC_KEY   cle publique (pk_live_... ou pk_sandbox_...), facultative
//   FEDAPAY_SANDBOX      false pour l'argent reel ; sinon mode test FedaPay
//   PUBLIC_SITE_URL      adresse du site client (retour apres paiement)
// ============================================================
const axios = require('axios');

const bad = (v) => !v || /^(demo_|your_)/.test(v);

function fedapayConfig() {
  const secret = (process.env.FEDAPAY_SECRET_KEY || '').trim();
  // Mode deduit de la cle si FEDAPAY_SANDBOX n'est pas precise
  const sandbox = (process.env.FEDAPAY_SANDBOX || '').trim()
    ? process.env.FEDAPAY_SANDBOX.trim() !== 'false'
    : !/^sk_live_/.test(secret);
  return {
    secret,
    publicKey: (process.env.FEDAPAY_PUBLIC_KEY || '').trim(),
    sandbox,
    host: process.env.FEDAPAY_API_HOST || (sandbox ? 'https://sandbox-api.fedapay.com' : 'https://api.fedapay.com'),
    site: (process.env.PUBLIC_SITE_URL || 'https://www.wayibenin.com').replace(/\/$/, ''),
  };
}

function hasFedapayKeys() { return !bad(fedapayConfig().secret); }

// Les reponses FedaPay sont parfois enveloppees ("v1/transaction", "v1/token"...)
function unwrap(data, key) {
  if (!data || typeof data !== 'object') return data;
  const w = data[`v1/${key}`] || data[key];
  return w && typeof w === 'object' ? w : data;
}

function client() {
  const c = fedapayConfig();
  return axios.create({
    baseURL: `${c.host}/v1`,
    timeout: 20000,
    headers: { Authorization: `Bearer ${c.secret}`, 'Content-Type': 'application/json' },
  });
}

function splitName(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstname: 'Client', lastname: 'WAYI' };
  if (parts.length === 1) return { firstname: parts[0], lastname: parts[0] };
  return { firstname: parts.slice(0, -1).join(' '), lastname: parts[parts.length - 1] };
}

// Numero beninois au format FedaPay (sans indicatif, 10 chiffres depuis 2024)
function localPhone(phone = '') {
  let d = String(phone).replace(/\D/g, '');
  if (d.startsWith('229')) d = d.slice(3);
  return d.length >= 8 ? d : null;
}

/**
 * Cree la transaction et renvoie le lien de la page de paiement FedaPay.
 */
async function createFedapayPayment({ amount, orderId, customer = {} }) {
  const c = fedapayConfig();
  const api = client();
  const { firstname, lastname } = splitName(customer.name);
  const number = localPhone(customer.phone);
  const body = {
    description: `Commande WAYI ${orderId}`,
    amount: Math.round(Number(amount)),
    currency: { iso: 'XOF' },
    callback_url: `${c.site}/?paiement=${encodeURIComponent(orderId)}`,
    merchant_reference: String(orderId),
    custom_metadata: { orderId: String(orderId) },
    customer: {
      firstname, lastname,
      ...(customer.email ? { email: customer.email } : {}),
      ...(number ? { phone_number: { number, country: 'bj' } } : {}),
    },
  };
  try {
    let created;
    try {
      created = unwrap((await api.post('/transactions', body)).data, 'transaction');
    } catch (err) {
      // Certains comptes refusent les champs facultatifs : on reessaie avec le strict minimum
      if (err.response?.status !== 422 && err.response?.status !== 400) throw err;
      const { merchant_reference, custom_metadata, customer: _c, ...minimal } = body;
      created = unwrap((await api.post('/transactions', minimal)).data, 'transaction');
    }
    const id = created?.id;
    if (!id) throw new Error('Reponse FedaPay sans identifiant de transaction');
    const tok = unwrap((await api.post(`/transactions/${id}/token`)).data, 'token');
    const url = tok?.url || (tok?.token ? `https://process.fedapay.com/${tok.token}` : null);
    if (!url) throw new Error('Reponse FedaPay sans lien de paiement');
    return { success: true, provider: 'fedapay', redirect: true, status: 'awaiting_payment', transactionId: String(id), url, sandbox: c.sandbox, amount, orderId };
  } catch (err) {
    console.error('[FedaPay] Creation impossible :', err.response?.status, JSON.stringify(err.response?.data || err.message).slice(0, 400));
    return { success: false, error: "Le paiement en ligne n'a pas pu démarrer. Réessaie dans un instant ou choisis « Espèces à la livraison »." };
  }
}

/**
 * Statut reel d'une transaction, demande a FedaPay.
 */
async function getFedapayTransaction(transactionId) {
  try {
    const t = unwrap((await client().get(`/transactions/${encodeURIComponent(transactionId)}`)).data, 'transaction');
    const status = String(t?.status || '').toLowerCase();
    return {
      success: status === 'approved' || status === 'transferred',
      status, transactionId: String(t?.id ?? transactionId),
      amount: t?.amount !== undefined ? Number(t.amount) : undefined,
      reference: t?.merchant_reference || t?.custom_metadata?.orderId || null,
      verified: true,
    };
  } catch (err) {
    console.error('[FedaPay] Verification impossible :', err.response?.status, JSON.stringify(err.response?.data || err.message).slice(0, 300));
    return { success: false, status: 'error', error: 'Vérification impossible' };
  }
}

// Depot (payout) du solde FedaPay vers un numero Mobile Money (ex. frais de livraison du livreur).
// Necessite que les depots soient actives sur le compte FedaPay ; sinon FedaPay refuse
// et l'appelant garde la somme dans le compte du livreur (reglement manuel en fin de journee).
async function createFedapayPayout({ amount, phone, name, email, description }) {
  const cfg = fedapayConfig();
  if (bad(cfg.secret)) return { success: false, error: 'FedaPay non configure' };
  const headers = { Authorization: `Bearer ${cfg.secret}`, 'Content-Type': 'application/json' };
  const parts = String(name || 'Livreur WAYI').trim().split(/\s+/);
  try {
    const { data } = await axios.post(`${cfg.host}/v1/payouts`, {
      amount: Math.round(amount), currency: { iso: 'XOF' }, description: description || 'Frais de livraison WAYI',
      customer: { firstname: parts[0], lastname: parts.slice(1).join(' ') || parts[0], email: email || undefined,
        phone_number: { number: phone, country: 'bj' } },
    }, { headers, timeout: 20000 });
    const payout = unwrap(data, 'payout');
    if (!payout?.id) return { success: false, error: 'Reponse FedaPay inattendue' };
    await axios.put(`${cfg.host}/v1/payouts/start`, { payouts: [{ id: payout.id, phone_number: { number: phone, country: 'bj' } }] }, { headers, timeout: 20000 });
    return { success: true, payoutId: payout.id };
  } catch (err) {
    return { success: false, error: err.response?.data?.message || err.message };
  }
}

module.exports = { fedapayConfig, hasFedapayKeys, createFedapayPayment, getFedapayTransaction, createFedapayPayout };
