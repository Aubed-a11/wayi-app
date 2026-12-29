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

const W = 1086, H = 1448; // format du template WAYI (3:4)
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
  const seen = new Set(); // un meme plat propose a plusieurs moments de la journee : une seule fois
  for (const d of list) {
    if (out.length >= max) break;
    const key = String(d.name || '').trim().toLowerCase();
    if (seen.has(key)) continue;
    const buf = await loadImage(d.image);
    if (!buf) continue;
    const meta = await sharp(buf).metadata().catch(() => null);
    if (!meta || Math.min(meta.width || 0, meta.height || 0) < MIN_SIDE) continue;
    seen.add(key);
    out.push({ ...d, _buf: buf });
  }
  return out;
}

// Template WAYI fourni par l'equipe (WAYI_Template_Restaurant_Final) reproduit a l'identique,
// rempli avec les vraies donnees : logo, nom, plats (1 a 4) avec photo, nom et prix.
async function buildSvg(restaurant, dishes) {
  const wayiBuf = fs.readFileSync(path.join(__dirname, '..', 'assets', 'wayi-logo.png'));
  const [logoR, logoW, logoQr, qr] = await Promise.all([
    loadImage(restaurant.logo).then(async b => fit(b ? await sharp(b).trim({ threshold: 18 }).toBuffer().catch(() => b) : b, 632, 304, { contain: true })),
    fit(wayiBuf, 280, 280, { contain: true }),
    fit(wayiBuf, 90, 90, { contain: true }),
    QRCode.toString(SITE, { type: 'svg', margin: 0, errorCorrectionLevel: 'H', color: { dark: '#2B1A12', light: '#FFFFFF' } }),
  ]);
  if (!logoR) throw Object.assign(new Error('Logo du restaurant illisible'), { code: 'NO_LOGO' });

  const T = (x, y, txt, size, weight, fill, anchor = 'middle', extra = '') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" ${extra}>${esc(txt)}</text>`;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F57A1A"/><stop offset="0.55" stop-color="${ORANGE}"/><stop offset="1" stop-color="#E4570B"/></linearGradient>
    <filter id="sh" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#C2410C" flood-opacity="0.18"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#FFFFFF"/>`;

  // 1. En-tete : cadre du logo du restaurant x logo WAYI
  svg += `<g filter="url(#sh)"><rect x="168" y="30" width="352" height="180" rx="34" fill="#FFFFFF" stroke="${ORANGE}" stroke-width="6"/></g>
  <image x="186" y="44" width="316" height="152" href="${logoR}" preserveAspectRatio="xMidYMid meet"/>
  ${T(580, 148, 'x', 64, 800, INK)}
  <image x="620" y="14" width="250" height="250" href="${logoW}"/>`;

  // 2. Titre : nom du restaurant + « est sur WAYI »
  const name = String(restaurant.name || '').trim();
  let lines = wrap(name, 16, 2);
  let size = 104;
  if (lines.length === 1 && name.length > 13) size = Math.max(72, Math.floor(104 * 13 / name.length));
  if (lines.length === 2) size = 62;
  let y = 262 + size * 0.8;
  for (const l of lines) { svg += T(W / 2, y, l, size, 900, INK, 'middle', 'letter-spacing="-2"'); y += size * 1.02; }
  y += 92 - size * 1.02;
  svg += `<text xml:space="preserve" x="${W / 2}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="100" font-weight="900" letter-spacing="-2"><tspan fill="${INK}">est sur </tspan><tspan fill="${ORANGE}">WAYI</tspan></text>`;
  y += 56;
  svg += T(W / 2, y, 'Commandez vos plats préférés, on vous les livre bien chauds', 31, 700, INK);

  // 3. Plats (1 a 4, mise en page adaptee, rien n'est invente)
  const top = y + 26, bot = 872;
  svg += `<rect x="14" y="${top}" width="${W - 28}" height="${bot - top}" rx="34" fill="#FFF8F2" stroke="${ORANGE}" stroke-width="5"/>`;
  const n = dishes.length;
  if (n === 1) {
    // Un seul plat : photo carree a gauche, nom et prix a droite (pas de bandeau ecrase)
    const d = dishes[0];
    const side = Math.round((bot - top) - 44);
    const x = 120, py = top + 22;
    const img = await fit(d._buf, side * 2, side * 2);
    svg += `<clipPath id="c0"><rect x="${x}" y="${py}" width="${side}" height="${side}" rx="26"/></clipPath>
    <image x="${x}" y="${py}" width="${side}" height="${side}" preserveAspectRatio="xMidYMid slice" href="${img}" clip-path="url(#c0)"/>
    <rect x="${x}" y="${py}" width="${side}" height="${side}" rx="26" fill="none" stroke="${ORANGE}" stroke-width="5"/>`;
    const tx = x + side + 60, tw = W - 60 - tx;
    const nl = wrap(d.name, Math.floor(tw / (40 * 0.58)), 3);
    let ty = py + side / 2 - (nl.length * 48) / 2 - 10;
    nl.forEach(l => { ty += 48; svg += T(tx, ty, l, 40, 800, INK, 'start'); });
    const price = fcfa(d.price), pw = price.length * 26 + 56;
    svg += `<g filter="url(#sh)"><rect x="${tx}" y="${ty + 26}" width="${pw}" height="70" rx="35" fill="url(#g)"/></g>
    ${T(tx + pw / 2, ty + 75, price, 42, 800, '#FFFFFF')}`;
  } else if (n > 0) {
    const inner = W - 28 - 32, gap = 22;
    const cardW = Math.min(n === 1 ? 420 : 300, (inner - gap * (n - 1)) / n);
    const rowW = n * cardW + (n - 1) * gap;
    const x0 = (W - rowW) / 2;
    const photoH = (bot - top) - 152;
    for (let i = 0; i < n; i++) {
      const d = dishes[i];
      const x = x0 + i * (cardW + gap);
      const py = top + 22;
      const img = await fit(d._buf, Math.round(cardW * 2), Math.round(photoH * 2));
      svg += `<clipPath id="c${i}"><rect x="${x}" y="${py}" width="${cardW}" height="${photoH}" rx="22"/></clipPath>
      <image x="${x}" y="${py}" width="${cardW}" height="${photoH}" preserveAspectRatio="xMidYMid slice" href="${img}" clip-path="url(#c${i})"/>
      <rect x="${x}" y="${py}" width="${cardW}" height="${photoH}" rx="22" fill="none" stroke="${ORANGE}" stroke-width="4"/>`;
      const fsN = n >= 4 ? 23 : 26;
      const nl = wrap(d.name, Math.floor(cardW / (fsN * 0.6)), 2);
      const ny = py + photoH + (nl.length > 1 ? 30 : 42);
      nl.forEach((l, k) => { svg += T(x + cardW / 2, ny + k * (fsN + 4), l, fsN, 700, INK); });
      const price = fcfa(d.price);
      const pw = Math.min(cardW - 10, Math.max(150, price.length * 21 + 40));
      const pyy = py + photoH + 72;
      svg += `<g filter="url(#sh)"><rect x="${x + cardW / 2 - pw / 2}" y="${pyy}" width="${pw}" height="58" rx="29" fill="url(#g)"/></g>
      ${T(x + cardW / 2, pyy + 42, price, 34, 800, '#FFFFFF')}`;
    }
  } else {
    svg += T(W / 2, (top + bot) / 2 + 14, 'Découvrez toute notre carte sur WAYI', 44, 800, INK);
  }

  // 4. Bandeau des 3 etapes
  const by = 892, bh = 128, bx = 14, bw = W - 28;
  svg += `<g filter="url(#sh)"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="50" fill="url(#g)"/></g>`;
  const cols = [[bx, 320], [bx + 320, 450], [bx + 770, bw - 770]];
  svg += `<rect x="${bx + 320}" y="${by + 22}" width="4" height="${bh - 44}" rx="2" fill="#FFFFFF" opacity="0.9"/><rect x="${bx + 770}" y="${by + 22}" width="4" height="${bh - 44}" rx="2" fill="#FFFFFF" opacity="0.9"/>`;
  const step = ([cx0, cw], num, l1, l2, l3) => {
    const c = cx0 + 62;
    let out = `<circle cx="${c}" cy="${by + bh / 2}" r="33" fill="#FFFFFF"/>${T(c, by + bh / 2 + 15, num, 44, 900, ORANGE)}`;
    const tx = cx0 + 108 + (cw - 108) / 2 - 4;
    if (l3) out += T(tx, by + 42, l1, 29, 800, '#FFFFFF') + T(tx, by + 77, l2, 29, 800, '#FFFFFF') + T(tx, by + 106, l3, 20, 700, '#FFFFFF');
    else out += T(tx, by + 58, l1, 31, 800, '#FFFFFF') + T(tx, by + 96, l2, 31, 800, '#FFFFFF');
    return out;
  };
  svg += step(cols[0], '1', 'Choisis', 'ton plat') + step(cols[1], '2', 'Paie par', 'Mobile Money', 'et paiement à la livraison') + step(cols[2], '3', 'Reçois-le', 'chez toi');

  // 5. Pied : QR code avec le logo WAYI au centre + coordonnees
  const fy = 1042;
  const qrInner = qr.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const qrView = (qr.match(/viewBox="([^"]+)"/) || [])[1] || '0 0 33 33';
  svg += `<rect x="20" y="${fy}" width="332" height="346" rx="30" fill="${ORANGE}"/>
  <rect x="28" y="${fy + 60}" width="316" height="278" rx="24" fill="#FFFFFF"/>
  ${T(186, fy + 41, 'Scanne et commande', 25, 800, '#FFFFFF')}
  <svg x="91" y="${fy + 98}" width="190" height="190" viewBox="${qrView}">${qrInner}</svg>
  <rect x="160" y="${fy + 167}" width="52" height="52" rx="12" fill="#FFFFFF"/>
  <image x="163" y="${fy + 170}" width="46" height="46" href="${logoQr}"/>
  <rect x="382" y="${fy + 34}" width="6" height="292" rx="3" fill="${ORANGE}"/>
  ${T(740, fy + 100, 'www.wayibenin.com', 50, 900, INK, 'middle', 'letter-spacing="-1"')}
  ${T(740, fy + 186, 'WhatsApp : 01 96 02 30 78', 40, 800, INK)}
  <rect x="416" y="${fy + 226}" width="654" height="76" rx="38" fill="#FDDCC0"/>
  ${T(743, fy + 275, 'Livraison à Cotonou et Abomey-Calavi', 27, 700, INK)}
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
  const png = await sharp(Buffer.from(svg), { density: 144 }).png({ compressionLevel: 9 }).toBuffer();
  const pdf = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [595.28, 793.7], margin: 0, info: { Title: `${restaurant.name} x WAYI`, Author: 'WAYI BENIN' } });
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
