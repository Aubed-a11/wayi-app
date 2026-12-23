// ============================================================
// Cote client, le nom des restaurants n'apparait jamais (demande du 23/12/2026) :
// les reponses JSON des routes client remplacent le nom, le logo et toute mention
// du restaurant par un libelle neutre. La position du restaurant reste visible
// (suivi du livreur). Les espaces restaurant, livreur et admin ne sont pas touches.
// ============================================================
const { restaurants } = require('../data/store');

const LIBELLE = 'Cuisine partenaire WAYI';
const SITE = process.env.PUBLIC_SITE_URL || 'https://www.wayibenin.com';
const LOGO = `${SITE}/logo.png`;

function echapper(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Noms a cacher : nom complet et nom court (sans « Restaurant », « Resto », « Chez »...)
function motif() {
  const noms = new Set();
  for (const r of restaurants || []) {
    const n = String(r.name || '').trim();
    if (n.length < 3) continue;
    noms.add(n);
    const court = n.replace(/\b(restaurant|resto|maquis|chez|le|la|les)\b/gi, '').replace(/\s+/g, ' ').trim();
    if (court.length >= 4) noms.add(court);
  }
  if (!noms.size) return null;
  const liste = [...noms].sort((a, b) => b.length - a.length).map(echapper);
  return new RegExp(`(?:restaurant\\s+)?(?:${liste.join('|')})(?:\\s+restaurant)?`, 'gi');
}

function nettoyerTexte(s, re) {
  if (!re || typeof s !== 'string' || /^https?:\/\//.test(s)) return s;
  re.lastIndex = 0;
  if (!re.test(s)) return s;
  re.lastIndex = 0;
  // « Brochette Guedalia » -> « Brochette maison » ; ailleurs -> libelle neutre
  return s.replace(re, (m, off, all) => {
    const avant = all.slice(0, off);
    return (/[A-Za-zÀ-ÿ]\s+$/.test(avant) && !/\b(chez|de|du|des|par|a|à|au|avec|le|la|les)\s+$/i.test(avant)) ? 'maison' : LIBELLE;
  });
}

function masquer(v, re, depth = 0) {
  if (depth > 12 || v == null) return v;
  if (typeof v === 'string') return nettoyerTexte(v, re);
  if (Array.isArray(v)) return v.map(x => masquer(x, re, depth + 1));
  if (typeof v !== 'object') return v;
  const out = {};
  const estResto = typeof v.id === 'string' && v.id.startsWith('resto-');
  for (const [k, val] of Object.entries(v)) {
    if (k === 'restaurantName' || k === 'restaurant_name') { out[k] = LIBELLE; continue; }
    if (estResto && k === 'name') { out[k] = LIBELLE; continue; }
    if (estResto && (k === 'logo' || k === 'restaurantLogo')) { out[k] = val ? LOGO : val; continue; }
    if (estResto && k === 'logoOverlay') { out[k] = null; continue; }
    if (k === 'restaurantLogo') { out[k] = val ? LOGO : val; continue; }
    out[k] = masquer(val, re, depth + 1);
  }
  return out;
}

// Middleware : a monter devant les routes vues par les clients
function masqueRestaurant() {
  return (req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body) => {
      const role = req.user && req.user.role;
      if (role && role !== 'client' && role !== 'user') return json(body);
      try { return json(masquer(body, motif())); } catch { return json(body); }
    };
    next();
  };
}

module.exports = { masqueRestaurant, masquer, motif, LIBELLE };
