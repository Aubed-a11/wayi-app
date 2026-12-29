// ============================================================
// WAYI - Affiche automatique d'un restaurant partenaire
// Template WAYI rempli avec les vraies donnees du restaurant :
// logo, nom, plats actifs avec leurs photos et leurs prix, QR code.
// Export PNG + PDF, enregistres dans uploads/posters/ et dans la fiche
// du restaurant (restaurant.poster), puis envoi par e-mail (une seule fois).
// Regles : aucun contenu invente, logo obligatoire, photos utilisees telles quelles.
// ============================================================
const fs = require('fs');
const path = require('path');

// Police embarquee (Montserrat, licence OFL) : rendu identique quel que soit le serveur
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const FC_DIR = path.join(__dirname, '..', 'assets', 'fontconfig');
try {
  fs.mkdirSync(FC_DIR, { recursive: true });
  const conf = path.join(FC_DIR, 'fonts.conf');
  if (!fs.existsSync(conf)) {
    fs.writeFileSync(conf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${FONT_DIR}</dir><include ignore_missing="yes">/etc/fonts/fonts.conf</include><cachedir>${path.join(FC_DIR, 'cache')}</cachedir></fontconfig>`);
  }
  process.env.FONTCONFIG_PATH = FC_DIR;
  process.env.FONTCONFIG_FILE = conf;
} catch { /* police systeme a defaut */ }

const axios = require('axios');
const sharp = require('sharp');
const QRCode = require('qrcode');
const PDFDocument = require('pdfkit');

const W = 1240, H = 1754; // A4 a 150 dpi
const ORANGE = '#F2690D', RED = '#A8321F', INK = '#15181F', MUTED = '#5B6170', SOFT = '#FFF4EB';
const FONT = "Montserrat, 'DejaVu Sans', Arial, sans-serif";
const SITE = 'https://www.wayibenin.com';
const UPLOADS = path.join(__dirname, '..', 'uploads');
const MIN_SIDE = 300; // photo plus petite : jugee trop faible, laissee de cote (jamais remplacee)

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} F`;

async function loadImage(url) {
  if (!url) return null;
  try {
    const m = String(url).match(/\/uploads\/(.+?)(\?|$)/);
    if (m) {
      const p = path.join(UPLOADS, decodeURIComponent(m[1]));
      if (p.startsWith(UPLOADS) && fs.existsSync(p)) return fs.readFileSync(p);
    }
    let u = String(url);
    if (u.startsWith('/')) u = (u.startsWith('/plats') || u.startsWith('/restaurants') ? SITE : (process.env.PUBLIC_API_URL || 'https://api.wayibenin.com')) + u;
    const r = await axios.get(u, { responseType: 'arraybuffer', timeout: 15000 });
    return Buffer.from(r.data);
  } catch { return null; }
}

// Image recadree (cover) en data URI, ou null si illisible / trop petite
async function fit(buf, w, h, { contain = false, minSide = 0 } = {}) {
  if (!buf) return null;
  try {
    const meta = await sharp(buf).metadata();
    if (minSide && Math.min(meta.width || 0, meta.height || 0) < minSide) return null;
    const out = await sharp(buf).rotate()
      .resize(w, h, { fit: contain ? 'contain' : 'cover', background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png().toBuffer();
    return `data:image/png;base64,${out.toString('base64')}`;
  } catch { return null; }
}

// Coupe un texte en lignes (largeur estimee) pour le titre et les noms de plats
function wrap(text, maxChars, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, '…'); }
  return lines;
}

// Plats retenus : actifs et disponibles, avec une photo exploitable, les mieux notes d'abord
async function pickDishes(dishes, max = 4) {
  const list = dishes
    .filter(d => d && d.available !== false && d.active !== false && !d.hidden && !d.archived && d.image)
    .sort((a, b) => (b.ordersCount || 0) - (a.ordersCount || 0) || (b.rating || 0) - (a.rating || 0));
  const out = [];
  for (const d of list) {
    if (out.length >= max) break;
    const buf = await loadImage(d.image);
    if (!buf) continue;
    const meta = await sharp(buf).metadata().catch(() => null);
    if (!meta || Math.min(meta.width || 0, meta.height || 0) < MIN_SIDE) continue;
    out.push({ ...d, _buf: buf });
  }
  return out;
}

async function buildSvg(restaurant, dishes) {
  const [logoR, logoW, qr] = await Promise.all([
    loadImage(restaurant.logo).then(b => fit(b, 220, 220, { contain: true })),
    fit(fs.readFileSync(path.join(__dirname, '..', 'assets', 'wayi-logo.png')), 220, 220, { contain: true }),
    QRCode.toString(SITE, { type: 'svg', margin: 0, color: { dark: INK, light: '#FFFFFF' } }),
  ]);
  if (!logoR) throw Object.assign(new Error('Logo du restaurant illisible'), { code: 'NO_LOGO' });

  const name = String(restaurant.name || '').trim();
  const titleLines = wrap(name, 18, 2);
  const titleSize = titleLines.some(l => l.length > 14) ? 72 : 84;

  let y = 70;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${ORANGE}"/><stop offset="1" stop-color="${RED}"/></linearGradient>
    <filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#15181F" flood-opacity="0.13"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#FFFFFF"/>
  <rect width="${W}" height="14" fill="url(#g)"/>`;

  // 1. Logos (logo du restaurant dans un carre arrondi)
  y = 64;
  const L = 180, lx = W / 2 - 40 - L;
  svg += `<clipPath id="lr"><rect x="${lx}" y="${y}" width="${L}" height="${L}" rx="38"/></clipPath>
  <g filter="url(#sh)"><rect x="${lx}" y="${y}" width="${L}" height="${L}" rx="38" fill="#FFFFFF"/></g>
  <image x="${lx}" y="${y}" width="${L}" height="${L}" href="${logoR}" clip-path="url(#lr)" preserveAspectRatio="xMidYMid meet"/>
  <text x="${W / 2}" y="${y + L / 2 + 16}" text-anchor="middle" font-family="${FONT}" font-size="46" font-weight="300" fill="${MUTED}">x</text>
  <image x="${W / 2 + 40}" y="${y}" width="${L}" height="${L}" href="${logoW}"/>`;
  y += L + 14;

  // 2. Titre et sous-titre
  for (const l of titleLines) { y += titleSize; svg += `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${titleSize}" font-weight="800" fill="${INK}">${esc(l)}</text>`; y += 4; }
  y += 66;
  svg += `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="60" font-weight="800" fill="${ORANGE}">est sur WAYI</text>`;
  y += 54;
  svg += `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="500" fill="${MUTED}">Commandez vos plats préférés, on vous les livre bien chauds</text>`;
  y += 44;

  // 3. Plats (mise en page selon le nombre reel de plats avec photo, rien n'est invente)
  const n = dishes.length;
  const areaTop = y, areaBottom = 1352, areaH = areaBottom - areaTop;
  if (n > 0) {
    const cols = n === 1 ? 1 : 2;
    const rows = Math.ceil(n / cols);
    const gap = 30, padX = 70;
    const cardW = n === 1 ? 820 : (W - padX * 2 - gap) / 2;
    const cardH = (areaH - gap * (rows - 1)) / rows;
    const footH = 88;
    const photoH = cardH - footH;
    for (let i = 0; i < n; i++) {
      const d = dishes[i];
      const r = Math.floor(i / cols), c = i % cols;
      const rowCount = Math.min(cols, n - r * cols);
      const rowW = rowCount * cardW + (rowCount - 1) * gap;
      const x0 = (W - rowW) / 2 + c * (cardW + gap);
      const y0 = areaTop + r * (cardH + gap);
      const img = await fit(d._buf, Math.round(cardW), Math.round(photoH));
      svg += `<g filter="url(#sh)"><rect x="${x0}" y="${y0}" width="${cardW}" height="${cardH}" rx="30" fill="#FFFFFF"/></g>
      <clipPath id="c${i}"><path d="M${x0} ${y0 + photoH}V${y0 + 30}a30 30 0 0 1 30 -30H${x0 + cardW - 30}a30 30 0 0 1 30 30V${y0 + photoH}Z"/></clipPath>
      <image x="${x0}" y="${y0}" width="${cardW}" height="${photoH}" preserveAspectRatio="xMidYMid slice" href="${img}" clip-path="url(#c${i})"/>`;
      const price = fcfa(d.price);
      const fs1 = 28;
      const maxChars = Math.floor((cardW - 56 - price.length * 19 - 24) / (fs1 * 0.56));
      const nm = wrap(d.name, maxChars, 1)[0] || '';
      svg += `<text x="${x0 + 26}" y="${y0 + photoH + 55}" font-family="${FONT}" font-size="${fs1}" font-weight="700" fill="${INK}">${esc(nm)}</text>
      <text x="${x0 + cardW - 26}" y="${y0 + photoH + 55}" text-anchor="end" font-family="${FONT}" font-size="30" font-weight="800" fill="${ORANGE}">${esc(price)}</text>`;
    }
  } else {
    svg += `<rect x="70" y="${areaTop}" width="${W - 140}" height="${areaH}" rx="30" fill="${SOFT}"/>
    <text x="${W / 2}" y="${areaTop + areaH / 2}" text-anchor="middle" font-family="${FONT}" font-size="40" font-weight="700" fill="${INK}">Découvrez toute notre carte sur WAYI</text>`;
  }

  // 4. Bandeau des 3 etapes
  const by = 1384, bh = 136;
  svg += `<rect x="60" y="${by}" width="${W - 120}" height="${bh}" rx="34" fill="url(#g)"/>`;
  const steps = ['Choisis ton plat', 'Paie par Mobile Money', 'Reçois-le chez toi'];
  const colW = (W - 120) / 3;
  steps.forEach((s, i) => {
    const cx = 60 + colW * i + colW / 2;
    svg += `<circle cx="${cx}" cy="${by + 42}" r="23" fill="#FFFFFF"/><text x="${cx}" y="${by + 52}" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="800" fill="${RED}">${i + 1}</text>
    <text x="${cx}" y="${by + 106}" text-anchor="middle" font-family="${FONT}" font-size="27" font-weight="700" fill="#FFFFFF">${esc(s)}</text>`;
  });

  // 5. Pied : QR code + coordonnees
  const fy = 1548;
  const qrInner = qr.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const qrView = (qr.match(/viewBox="([^"]+)"/) || [])[1] || '0 0 33 33';
  svg += `<rect x="90" y="${fy}" width="170" height="170" rx="22" fill="#FFFFFF" stroke="${ORANGE}" stroke-width="5"/>
  <svg x="105" y="${fy + 15}" width="140" height="140" viewBox="${qrView}">${qrInner}</svg>
  <text x="300" y="${fy + 42}" font-family="${FONT}" font-size="30" font-weight="800" fill="${INK}">Scanne et commande</text>
  <text x="300" y="${fy + 92}" font-family="${FONT}" font-size="44" font-weight="800" fill="${ORANGE}">www.wayibenin.com</text>
  <text x="300" y="${fy + 134}" font-family="${FONT}" font-size="27" font-weight="600" fill="${INK}">WhatsApp : 01 96 02 30 78</text>
  <text x="300" y="${fy + 168}" font-family="${FONT}" font-size="25" font-weight="500" fill="${MUTED}">Livraison à Cotonou et Abomey-Calavi</text>
  <rect y="${H - 14}" width="${W}" height="14" fill="url(#g)"/>
  </svg>`;
  return svg;
}

/**
 * Genere l'affiche d'un restaurant. Retourne { png, pdf, dishes } (Buffers).
 * Erreur code NO_LOGO si le logo manque : la generation est bloquee.
 */
async function generatePoster(restaurant, allDishes) {
  if (!restaurant?.logo) throw Object.assign(new Error('Logo du restaurant manquant'), { code: 'NO_LOGO' });
  const dishes = await pickDishes(allDishes, 4);
  const svg = await buildSvg(restaurant, dishes);
  const png = await sharp(Buffer.from(svg), { density: 72 }).png({ compressionLevel: 9 }).toBuffer();
  const pdf = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `${restaurant.name} x WAYI`, Author: 'WAYI BENIN' } });
    const chunks = [];
    doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.image(png, 0, 0, { width: doc.page.width, height: doc.page.height });
    doc.end();
  });
  return { png, pdf, dishes: dishes.map(d => d.id) };
}

// Enregistre les fichiers dans uploads/posters et dans la fiche du restaurant
function savePoster(restaurant, { png, pdf, dishes }) {
  const dir = path.join(UPLOADS, 'posters');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = Date.now();
  const base = `affiche-${restaurant.id}-${stamp}`;
  fs.writeFileSync(path.join(dir, `${base}.png`), png);
  fs.writeFileSync(path.join(dir, `${base}.pdf`), pdf);
  const api = process.env.PUBLIC_API_URL || 'https://api.wayibenin.com';
  restaurant.poster = {
    ...(restaurant.poster || {}),
    png: `${api}/uploads/posters/${base}.png`,
    pdf: `${api}/uploads/posters/${base}.pdf`,
    dishes, generatedAt: new Date(stamp).toISOString(),
  };
  return restaurant.poster;
}

module.exports = { generatePoster, savePoster };
