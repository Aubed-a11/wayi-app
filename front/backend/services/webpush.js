// ============================================================
// WAYI - Notifications du navigateur (Web Push)
// Le livreur ou le restaurant connecte sur son navigateur recoit une
// notification sur son telephone ou son ordinateur, meme ecran verrouille,
// sans appli installee. Les cles VAPID sont creees une seule fois sur le
// serveur et gardees dans son .env (jamais sur GitHub).
// ============================================================
const fs = require('fs');
const path = require('path');
let webpush = null;
try { webpush = require('web-push'); } catch { webpush = null; }

const MAX_SUBS = 5;
let ready = false;

function init() {
  if (ready || !webpush) return ready;
  let pub = process.env.VAPID_PUBLIC_KEY;
  let priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    const keys = webpush.generateVAPIDKeys();
    pub = keys.publicKey; priv = keys.privateKey;
    process.env.VAPID_PUBLIC_KEY = pub; process.env.VAPID_PRIVATE_KEY = priv;
    try {
      const f = path.join(__dirname, '..', '.env');
      let txt = ''; try { txt = fs.readFileSync(f, 'utf8'); } catch (_) {}
      txt = txt.split(/\r?\n/).filter(l => !/^\s*VAPID_(PUBLIC|PRIVATE)_KEY\s*=/.test(l)).join('\n').replace(/\n*$/, '\n');
      fs.writeFileSync(f, `${txt}VAPID_PUBLIC_KEY=${pub}\nVAPID_PRIVATE_KEY=${priv}\n`);
      console.log('[WebPush] Cles VAPID creees et gardees dans .env');
    } catch (e) { console.warn('[WebPush] Cles VAPID non sauvegardees :', e.message); }
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:contact@wayibenin.com', pub, priv);
  ready = true;
  return ready;
}

function publicKey() { init(); return process.env.VAPID_PUBLIC_KEY || null; }

function validSub(s) {
  return s && typeof s.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000
    && s.keys && typeof s.keys.p256dh === 'string' && typeof s.keys.auth === 'string';
}

function addSubscription(account, sub, lists) {
  if (!account || !validSub(sub)) return false;
  const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
  // Un meme navigateur ne recoit que les alertes du dernier compte connecte
  for (const list of lists) list.forEach(a => { if (a !== account && Array.isArray(a.webPushSubs)) a.webPushSubs = a.webPushSubs.filter(x => x.endpoint !== clean.endpoint); });
  account.webPushSubs = [clean, ...(account.webPushSubs || []).filter(x => x.endpoint !== clean.endpoint)].slice(0, MAX_SUBS);
  return true;
}

function removeSubscription(account, endpoint) {
  if (!account?.webPushSubs) return;
  account.webPushSubs = account.webPushSubs.filter(x => x.endpoint !== endpoint);
}

async function sendToAccount(account, { title, body, url, tag, data = {} }) {
  const subs = account?.webPushSubs || [];
  if (!subs.length || !init()) return 0;
  const payload = JSON.stringify({ title, body, url: url || '/', tag: tag || data.type || 'wayi', data });
  let sent = 0;
  for (const sub of [...subs]) {
    try {
      await webpush.sendNotification(sub, payload, { TTL: 600, urgency: 'high' });
      sent++;
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) removeSubscription(account, sub.endpoint);
      else console.warn('[WebPush] Echec :', e?.statusCode || e?.message);
    }
  }
  return sent;
}

module.exports = { init, publicKey, addSubscription, removeSubscription, sendToAccount };
