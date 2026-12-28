// ============================================================
// WAYI - Telephones qui recoivent les notifications push
// POST   /api/devices  { token }  enregistre le telephone du compte connecte
// DELETE /api/devices  { token }  a la deconnexion
// ============================================================
const express = require('express');
const { auth } = require('../middleware/auth');
const { accountFor, registerToken, removeToken } = require('../services/push');

const router = express.Router();

router.post('/', auth, (req, res) => {
  const account = accountFor(req.user);
  if (!account) return res.status(404).json({ error: 'Compte introuvable' });
  if (!registerToken(account, req.body?.token)) return res.status(400).json({ error: 'Jeton de notification invalide' });
  res.json({ ok: true });
});

router.delete('/', auth, (req, res) => {
  removeToken(accountFor(req.user), String(req.body?.token || req.query?.token || ''));
  res.json({ ok: true });
});

// Notifications du navigateur (Web Push)
// GET  /api/devices/webpush/key        cle publique VAPID
// POST /api/devices/webpush { subscription }   abonne le navigateur du compte connecte
// DELETE /api/devices/webpush { endpoint }
router.get('/webpush/key', (req, res) => {
  const key = require('../services/webpush').publicKey();
  if (!key) return res.status(503).json({ error: 'Notifications du navigateur indisponibles' });
  res.json({ key });
});

router.post('/webpush', auth, (req, res) => {
  const account = accountFor(req.user);
  if (!account) return res.status(404).json({ error: 'Compte introuvable' });
  const { users, drivers, merchants, admins } = require('../data/store');
  if (!require('../services/webpush').addSubscription(account, req.body?.subscription, [users, drivers, merchants, admins])) return res.status(400).json({ error: 'Abonnement invalide' });
  // Une fois activees sur un appareil, les notifications sont voulues pour tout le compte :
  // chaque autre appareil ou ce compte est ouvert les active au premier toucher.
  account.pushWanted = true;
  try { const { persistToDatabase } = require('../data/store'); if (typeof persistToDatabase === 'function') persistToDatabase(); } catch (_) {}
  res.json({ ok: true });
});

// GET /api/devices/webpush/status : notifications deja activees sur un appareil de ce compte ?
router.get('/webpush/status', auth, (req, res) => {
  const account = accountFor(req.user);
  if (!account) return res.status(404).json({ error: 'Compte introuvable' });
  const devices = (account.webPushSubs || []).length;
  res.json({ wanted: !!account.pushWanted || devices > 0, devices });
});

router.post('/webpush/test', auth, async (req, res) => {
  const account = accountFor(req.user);
  const sent = await require('../services/webpush').sendToAccount(account, { title: 'WAYI', body: 'Les notifications sont activées sur cet appareil.', tag: 'wayi-test' });
  res.json({ ok: sent > 0, sent });
});

router.delete('/webpush', auth, (req, res) => {
  require('../services/webpush').removeSubscription(accountFor(req.user), String(req.body?.endpoint || ''));
  res.json({ ok: true });
});

module.exports = router;
