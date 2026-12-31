// ============================================================
// E-mails WAYI : une seule mise en page pour tous les messages
// (logo, couleurs de la marque, blocs prets a l'emploi).
// HTML compatible messageries : tableaux et styles en ligne.
// ============================================================
const SITE = process.env.PUBLIC_SITE_URL || 'https://www.wayibenin.com';
const LOGO = `${SITE}/email-logo.png`;
const BRAND = '#F2690D', BRAND_DARK = '#A8321F', INK = '#15181F', MUTED = '#6B7280', SOFT = '#FFF4EB';
const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Blocs ──────────────────────────────────────────────────────
const title = (t) => `<h1 style="${FONT}margin:0 0 14px;font-size:24px;line-height:1.3;font-weight:800;color:${INK};">${t}</h1>`;
const p = (t) => `<p style="${FONT}margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151;">${t}</p>`;
const small = (t) => `<p style="${FONT}margin:14px 0 0;font-size:13px;line-height:1.55;color:${MUTED};">${t}</p>`;

function codeBox(code, note = 'Ce code expire dans 10 minutes.') {
  const spaced = esc(code).split('').join('&nbsp;');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;"><tr><td align="center"
    style="background:${SOFT};border:1px dashed ${BRAND};border-radius:16px;padding:22px 12px;">
    <div style="${FONT}font-size:12px;letter-spacing:2px;color:${BRAND_DARK};font-weight:700;margin-bottom:8px;">TON CODE</div>
    <div style="${FONT}font-size:34px;letter-spacing:4px;font-weight:800;color:${INK};">${spaced}</div>
    ${note ? `<div style="${FONT}font-size:13px;color:${MUTED};margin-top:10px;">${note}</div>` : ''}
  </td></tr></table>`;
}

function infoBox(rows) {
  const tr = rows.map(([k, v]) => `<tr>
      <td style="${FONT}padding:10px 0;font-size:13.5px;color:${MUTED};border-bottom:1px solid #F1E3D6;">${k}</td>
      <td align="right" style="${FONT}padding:10px 0;font-size:14.5px;font-weight:700;color:${INK};border-bottom:1px solid #F1E3D6;">${v}</td></tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;background:${SOFT};border-radius:16px;">
    <tr><td style="padding:8px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${tr}</table></td></tr></table>`;
}

function button(label, url) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;"><tr>
    <td style="border-radius:14px;background:${BRAND};background-image:linear-gradient(90deg,${BRAND},#D85A2E,${BRAND_DARK});">
      <a href="${url}" style="${FONT}display:inline-block;padding:14px 26px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:14px;">${label}</a>
    </td></tr></table>`;
}

// ── Mise en page commune ───────────────────────────────────────
function layout({ preheader = '', body, footer = 'Tu reçois ce message parce que tu utilises WAYI.' }) {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>WAYI</title></head>
<body style="margin:0;padding:0;background:#F4F5F7;" data-wayi-mail="1">
<span style="display:none!important;opacity:0;color:transparent;max-height:0;overflow:hidden;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F5F7;"><tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 28px rgba(21,24,31,0.08);">
    <tr><td align="center" style="background:${SOFT};padding:26px 20px 18px;">
      <a href="${SITE}" style="text-decoration:none;"><img src="${LOGO}" width="78" height="78" alt="WAYI" style="display:block;border:0;width:78px;height:auto;"></a>
      <div style="${FONT}margin-top:8px;font-size:13px;color:${BRAND_DARK};font-weight:700;">Les bons plats, livrés chez toi.</div>
    </td></tr>
    <tr><td style="height:5px;line-height:5px;font-size:0;background:${BRAND};background-image:linear-gradient(90deg,#FF8A2B,${BRAND},${BRAND_DARK});">&nbsp;</td></tr>
    <tr><td style="padding:30px 30px 24px;">${body}</td></tr>
    <tr><td style="padding:18px 30px 26px;border-top:1px solid #F1F2F4;">
      <p style="${FONT}margin:0;font-size:12px;line-height:1.6;color:#9CA3AF;">${footer}<br>
      Une question ? Écris-nous à <a href="mailto:contact@wayibenin.com" style="color:${BRAND};text-decoration:none;">contact@wayibenin.com</a><br>
      WAYI Bénin · <a href="${SITE}" style="color:${BRAND};text-decoration:none;">wayibenin.com</a></p>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

// ── Messages ───────────────────────────────────────────────────
const hello = (name) => p(`Bonjour <b>${esc(String(name || '').split(' ')[0] || '')}</b>,`);

const verificationCode = ({ name, code, context = 'pour créer ton compte WAYI' }) => layout({
  preheader: `Ton code WAYI : ${code}`,
  body: title('Ton code de vérification') + (name ? hello(name) : '') + p(`Voici ton code ${context}.`) + codeBox(code)
    + small("Si tu n'as rien demandé, ignore simplement ce message."),
});

const passwordReset = ({ name, code }) => layout({
  preheader: `Ton code pour changer de mot de passe : ${code}`,
  body: title('Nouveau mot de passe') + hello(name) + p('Voici ton code pour choisir un nouveau mot de passe WAYI.') + codeBox(code)
    + small("Si tu n'as rien demandé, ignore ce message : ton mot de passe actuel reste valable."),
});

const welcomeAccount = ({ name, role, email, password, url, extra }) => layout({
  preheader: `Ton compte ${role} WAYI est prêt`,
  body: title(`Bienvenue chez WAYI !`) + hello(name)
    + p(`Ton compte ${role} vient d'être créé. Voici tes identifiants de connexion :`)
    + infoBox([['E-mail', esc(email)], ['Mot de passe temporaire', `<span style="font-family:Consolas,Menlo,monospace;font-size:16px;letter-spacing:1px;color:${BRAND_DARK};">${esc(password)}</span>`]])
    + button('Me connecter', url)
    + (extra ? p(extra) : '')
    + small('Pour ta sécurité, change ce mot de passe dès ta première connexion et ne le partage avec personne.'),
});

const orderConfirmed = (d) => layout({
  preheader: `Commande ${d.orderId} confirmée`,
  body: title('Commande confirmée') + hello(d.userName)
    + p('Ta commande a bien été reçue. Elle est en préparation.')
    + (d.itemsHtml || '')
    + infoBox([['Commande', esc(d.orderId)], ['Livraison estimée', esc(d.estimatedTime || '30-45 min')], ['Total', `<span style="color:${BRAND};">${esc(d.total)} FCFA</span>`]])
    + button('Suivre ma commande', SITE)
    + small('Merci de faire confiance à WAYI.'),
});

const orderDelivered = (d) => layout({
  preheader: 'Ta commande est arrivée, bon appétit !',
  body: title('Livré, bon appétit !') + hello(d.userName)
    + p('Ta commande est arrivée. On espère que tu vas te régaler.')
    + p("Ton avis aide les autres clients : prends quelques secondes pour noter ton plat dans l'application.")
    + button('Noter ma commande', SITE),
});

const orderCancelled = (d) => layout({
  preheader: `Commande ${d.orderId} annulée`,
  body: title('Commande annulée') + hello(d.userName)
    + p(`Ta commande <b>${esc(d.orderId)}</b> a été annulée.`)
    + p("Si tu avais déjà payé, le remboursement est fait automatiquement sur ton moyen de paiement.")
    + button('Commander à nouveau', SITE),
});

// Message libre deja ecrit en HTML : on l'habille avec la mise en page
// Menu de la semaine : affiche visuelle (bandeau, grille de photos, prix en pastille, bouton)
const PERIOD_COLORS = { petit_dejeuner: ['#FFB020', '#FFF6E0'], dejeuner: [BRAND, '#FFEFE3'], gouter: ['#E0567A', '#FDECF1'], diner: ['#3D3A8C', '#ECEBFA'] };
const weeklyMenu = ({ name, sections, url = SITE, total }) => {
  const first = esc(String(name || '').split(' ')[0] || '');
  const hero = sections.flatMap(s => s.dishes).find(d => d.image);
  const card = (d, c) => `<td width="50%" valign="top" style="padding:6px;">
      <a href="${url}" style="text-decoration:none;display:block;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #F0E6DC;">
        <tr><td style="padding:0;line-height:0;">${d.image ? `<img src="${esc(d.image)}" width="236" alt="${esc(String(d.name).trim())}" style="display:block;width:100%;height:150px;object-fit:cover;border:0;">` : `<div style="height:150px;background:${c[1]};"></div>`}</td></tr>
        <tr><td style="${FONT}padding:10px 12px 4px;font-size:14px;font-weight:800;line-height:1.3;color:${INK};">${esc(String(d.name).trim())}</td></tr>
        <tr><td style="padding:4px 12px 12px;"><span style="${FONT}display:inline-block;padding:5px 10px;border-radius:999px;background:${c[0]};color:#ffffff;font-size:13px;font-weight:800;">${Number(d.price || 0).toLocaleString('fr-FR')} F</span></td></tr>
      </table></a></td>`;
  const grid = (dishes, c) => {
    const rows = [];
    for (let i = 0; i < dishes.length; i += 2) rows.push(`<tr>${card(dishes[i], c)}${dishes[i + 1] ? card(dishes[i + 1], c) : '<td width="50%" style="padding:6px;"></td>'}</tr>`);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join('')}</table>`;
  };
  const section = (sec) => {
    const c = PERIOD_COLORS[sec.id] || [BRAND, SOFT];
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0;background:${c[1]};border-radius:20px;">
      <tr><td style="padding:16px 12px 10px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="${FONT}padding:0 6px;"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c[0]};"></span>
            <span style="font-size:19px;font-weight:900;color:${INK};letter-spacing:-0.2px;">&nbsp;${esc(sec.label)}</span></td>
          <td align="right" style="${FONT}padding:0 6px;font-size:12.5px;font-weight:700;color:${c[0]};white-space:nowrap;">${esc(sec.hours || '')} · ${sec.dishes.length} plat${sec.dishes.length > 1 ? 's' : ''}</td>
        </tr></table>
        <div style="height:6px;"></div>
        ${grid(sec.dishes, c)}
      </td></tr></table>`;
  };
  const body = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:22px;overflow:hidden;background:${INK};">
      ${hero ? `<tr><td style="padding:0;line-height:0;"><img src="${esc(hero.image)}" width="500" alt="" style="display:block;width:100%;height:210px;object-fit:cover;border:0;opacity:0.92;"></td></tr>` : ''}
      <tr><td style="padding:22px 24px 24px;background:${INK};background-image:linear-gradient(135deg,${INK},#3A1D12);">
        <div style="${FONT}font-size:13px;font-weight:700;color:#FFB27A;">Bonjour ${first},</div>
        <div style="${FONT}margin-top:6px;font-size:30px;line-height:1.1;font-weight:900;color:#ffffff;letter-spacing:-0.5px;">Ta semaine<br><span style="color:${BRAND};">gourmande</span> est servie.</div>
        <div style="${FONT}margin-top:10px;font-size:14.5px;line-height:1.5;color:#E5E7EB;">${total} plats à découvrir, du petit-déjeuner au dîner, livrés chauds chez toi.</div>
        <div style="height:14px;"></div>${button('Je commande maintenant', url)}
      </td></tr>
    </table>
    ${sections.map(section).join('')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:28px 0 0;border-radius:20px;background:${BRAND};background-image:linear-gradient(120deg,#FF8A2B,${BRAND},${BRAND_DARK});">
      <tr><td align="center" style="padding:26px 22px;">
        <div style="${FONT}font-size:22px;font-weight:900;color:#ffffff;line-height:1.2;">Une petite faim ?</div>
        <div style="${FONT}margin-top:6px;font-size:14px;color:#FFF1E6;">Choisis ton plat, on s'occupe du reste.</div>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px auto 0;"><tr><td style="border-radius:14px;background:#ffffff;">
          <a href="${url}" style="${FONT}display:inline-block;padding:14px 30px;font-size:15.5px;font-weight:900;color:${BRAND_DARK};text-decoration:none;border-radius:14px;">Passe ta commande</a>
        </td></tr></table>
      </td></tr>
    </table>
    ${small('Livraison à Cotonou, Abomey-Calavi et environs. Paiement Mobile Money ou espèces à la livraison.')}`;
  return layout({ preheader: `Bonjour ${first}, ${total} plats t'attendent cette semaine sur WAYI.`, body });
};


// Dimanche de fin d'année : 3 plats africains mis en avant + comment commander
const sundayFeast = ({ name, dishes = [], url = SITE }) => {
  const first = esc(String(name || '').split(' ')[0] || '');
  const card = (d) => `<tr><td style="padding:0 0 14px;">
    <a href="${url}" style="text-decoration:none;display:block;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #F0E6DC;">
      <tr><td style="padding:0;line-height:0;"><img src="${esc(d.image)}" width="500" alt="${esc(String(d.name).trim())}" style="display:block;width:100%;height:190px;object-fit:cover;border:0;"></td></tr>
      <tr><td style="padding:14px 16px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="${FONT}font-size:17px;font-weight:900;color:${INK};line-height:1.3;">${esc(String(d.name).trim())}</td>
          <td align="right" style="white-space:nowrap;"><span style="${FONT}display:inline-block;padding:6px 12px;border-radius:999px;background:${BRAND};color:#ffffff;font-size:14px;font-weight:900;">${Number(d.price || 0).toLocaleString('fr-FR')} F</span></td>
        </tr></table>
        <div style="${FONT}margin-top:6px;font-size:13.5px;line-height:1.5;color:${MUTED};">${esc(d.pitch || '')}</div>
      </td></tr>
    </table></a></td></tr>`;
  const step = (n, t, s) => `<tr><td style="padding:0 0 12px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td valign="top" style="padding-right:12px;"><div style="${FONT}width:30px;height:30px;line-height:30px;border-radius:50%;background:${BRAND};color:#fff;text-align:center;font-size:15px;font-weight:900;">${n}</div></td>
      <td valign="top" style="${FONT}font-size:14.5px;line-height:1.5;color:#374151;"><b style="color:${INK};">${t}</b><br>${s}</td></tr></table></td></tr>`;
  const body = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:22px;overflow:hidden;background:${BRAND};background-image:linear-gradient(135deg,#FF8A2B,${BRAND},${BRAND_DARK});">
      <tr><td style="padding:28px 24px 26px;">
        <div style="${FONT}font-size:14px;font-weight:700;color:#FFE7D3;">Bonjour ${first},</div>
        <div style="${FONT}margin-top:8px;font-size:30px;line-height:1.12;font-weight:900;color:#ffffff;letter-spacing:-0.5px;">C'est le dernier<br>dimanche de l'année !</div>
        <div style="${FONT}margin-top:12px;font-size:15px;line-height:1.55;color:#FFF4EB;">Les fêtes sont là, la famille est réunie... alors aujourd'hui, pas de corvée en cuisine. Laisse WAYI t'apporter un bon déjeuner bien de chez nous, et profite de chaque moment avec tes proches.</div>
        <div style="height:16px;"></div>
        <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:14px;background:#ffffff;">
          <a href="${url}" style="${FONT}display:inline-block;padding:14px 28px;font-size:15.5px;font-weight:900;color:${BRAND_DARK};text-decoration:none;border-radius:14px;">Je commande le déjeuner</a>
        </td></tr></table>
      </td></tr>
    </table>
    <div style="${FONT}margin:28px 0 14px;font-size:21px;font-weight:900;color:${INK};">Nos coups de cœur pour ce dimanche</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${dishes.map(card).join('')}</table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 0;background:${SOFT};border-radius:20px;">
      <tr><td style="padding:22px 20px 10px;">
        <div style="${FONT}font-size:19px;font-weight:900;color:${INK};margin-bottom:14px;">Commander, c'est simple</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${step(1, 'Va sur wayibenin.com', 'Connecte-toi avec ton compte WAYI.')}
          ${step(2, 'Choisis tes plats', 'Ajoute-les au panier, autant que de gourmands à table.')}
          ${step(3, 'Indique ton adresse', 'Ton adresse avec un repère, ou ta position sur la carte.')}
          ${step(4, 'Paie comme tu veux', 'Mobile Money, carte, ou espèces à la livraison.')}
          ${step(5, 'Régale-toi', 'Ton livreur t\'apporte tout chaud, et tu le suis en direct.')}
        </table>
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0;border-radius:20px;background:${INK};background-image:linear-gradient(135deg,${INK},#3A1D12);">
      <tr><td align="center" style="padding:24px 22px;">
        <div style="${FONT}font-size:20px;font-weight:900;color:#ffffff;">Bon dimanche et bonnes fêtes en famille !</div>
        <div style="${FONT}margin-top:6px;font-size:14px;color:#E5E7EB;">Toute l'équipe WAYI te souhaite une belle fin d'année.</div>
        <div style="height:14px;"></div>${button('Passe ta commande', url)}
      </td></tr>
    </table>
    ${small('Livraison à Cotonou, Abomey-Calavi et environs. Déjeuner servi de 12h à 15h.')}`;
  return layout({ preheader: `${first}, dernier dimanche de l'année : on t'apporte le déjeuner en famille.`, body });
};

// E-mail du 31 decembre : propositions pour le dejeuner et le diner
const newYearFeast = ({ name, lunch = [], dinner = [], url = SITE }) => {
  const first = esc(String(name || '').split(' ')[0] || '');
  const card = (d) => `<tr><td style="padding:0 0 14px;">
    <a href="${url}" style="text-decoration:none;display:block;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #F0E6DC;">
      <tr><td style="padding:0;line-height:0;"><img src="${esc(d.image)}" width="500" alt="${esc(String(d.name).trim())}" style="display:block;width:100%;height:190px;object-fit:cover;border:0;"></td></tr>
      <tr><td style="padding:14px 16px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="${FONT}font-size:17px;font-weight:900;color:${INK};line-height:1.3;">${esc(String(d.name).trim())}</td>
          <td align="right" style="white-space:nowrap;"><span style="${FONT}display:inline-block;padding:6px 12px;border-radius:999px;background:${BRAND};color:#ffffff;font-size:14px;font-weight:900;">${Number(d.price || 0).toLocaleString('fr-FR')} F</span></td>
        </tr></table>
        ${d.pitch ? `<div style="${FONT}margin-top:6px;font-size:13.5px;line-height:1.5;color:${MUTED};">${esc(d.pitch)}</div>` : ''}
      </td></tr>
    </table></a></td></tr>`;
  const section = (label, hint, list) => list.length ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 12px;"><tr>
      <td style="${FONT}font-size:21px;font-weight:900;color:${INK};">${label}</td>
      <td align="right" style="${FONT}font-size:13px;font-weight:700;color:${BRAND_DARK};white-space:nowrap;">${hint}</td>
    </tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list.map(card).join('')}</table>` : '';
  const body = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:22px;overflow:hidden;background:${BRAND};background-image:linear-gradient(135deg,#FF8A2B,${BRAND},${BRAND_DARK});">
      <tr><td style="padding:28px 24px 26px;">
        <div style="${FONT}font-size:14px;font-weight:700;color:#FFE7D3;">Bonjour ${first},</div>
        <div style="${FONT}margin-top:8px;font-size:30px;line-height:1.12;font-weight:900;color:#ffffff;letter-spacing:-0.5px;">Dernier jour<br>de l'année !</div>
        <div style="${FONT}margin-top:12px;font-size:15px;line-height:1.55;color:#FFF4EB;">Pour finir 2026 en beauté, fais-nous plaisir et fais-toi plaisir : commande ton déjeuner et ton dîner sur WAYI. Pendant que tu prépares la fête avec tes proches, on t'apporte de bons plats tout chauds jusqu'à ta porte.</div>
        <div style="height:16px;"></div>
        <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:14px;background:#ffffff;">
          <a href="${url}" style="${FONT}display:inline-block;padding:14px 28px;font-size:15.5px;font-weight:900;color:${BRAND_DARK};text-decoration:none;border-radius:14px;">Je commande maintenant</a>
        </td></tr></table>
      </td></tr>
    </table>
    ${section('Pour le déjeuner', 'de 12h à 15h', lunch)}
    ${section('Pour le dîner', 'dès 19h', dinner)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0;border-radius:20px;background:${INK};background-image:linear-gradient(135deg,${INK},#3A1D12);">
      <tr><td align="center" style="padding:24px 22px;">
        <div style="${FONT}font-size:20px;font-weight:900;color:#ffffff;">Merci d'avoir été avec nous en 2026 !</div>
        <div style="${FONT}margin-top:6px;font-size:14px;color:#E5E7EB;">Toute l'équipe WAYI te souhaite une très belle fête et une excellente année 2027.</div>
        <div style="height:14px;"></div>${button('Passe ta commande', url)}
      </td></tr>
    </table>
    ${small('Livraison à Cotonou, Abomey-Calavi et environs. Paiement par Mobile Money ou à la livraison.')}`;
  return layout({ preheader: `${first}, dernier jour de l'année : ton déjeuner et ton dîner livrés par WAYI.`, body });
};

const CHANNEL_URL = 'https://whatsapp.com/channel/0029VbEAQ3gChq6FlEhhgQ35';
const channelInvite = ({ name, url = CHANNEL_URL }) => layout({
  preheader: 'WAYI a sa chaîne WhatsApp officielle : abonne-toi.',
  body: [
    title('WAYI a sa chaîne WhatsApp'),
    hello(name),
    p('Nous venons de lancer la chaîne WhatsApp officielle <b>WAYI Bénin</b>. Tu y trouveras en premier la carte de la semaine, les nouveaux restaurants partenaires, les offres et toutes les nouveautés WAYI.'),
    p('Un clic pour t\'abonner : tu ne rates plus rien, et personne ne voit ton numéro.'),
    button('Suivre la chaîne WAYI', url),
    small('Partage aussi le lien à tes proches : ' + `<a href="${url}" style="color:${BRAND};">${url}</a>`),
  ].join(''),
});

const wrap = (html, subject = '') => (/data-wayi-mail/.test(html || '') ? html
  : layout({ preheader: subject, body: (subject ? title(esc(subject)) : '') + `<div style="${FONT}font-size:15px;line-height:1.6;color:#374151;">${html || ''}</div>` }));

// Bienvenue client : accroche + rappel d'activer les notifications
const welcomeClient = ({ name, existing = false }) => {
  const step = (n, t, d) => `<tr><td valign="top" style="padding:0 12px 14px 0;width:34px;">
      <div style="${FONT}width:30px;height:30px;line-height:30px;border-radius:50%;background:${BRAND};color:#fff;font-weight:800;font-size:14px;text-align:center;">${n}</div></td>
    <td style="${FONT}padding:0 0 14px;font-size:14.5px;line-height:1.55;color:#374151;"><b style="color:${INK};">${t}</b><br>${d}</td></tr>`;
  return layout({
    preheader: existing ? 'Active tes notifications WAYI : 30 secondes pour ne plus rien rater.' : 'Bienvenue sur WAYI : active tes notifications pour ne rien rater.',
    body: title(existing ? 'Ne rate plus rien de WAYI' : 'Bienvenue sur WAYI, la table est mise !')
      + hello(name)
      + p(existing
        ? "Merci de faire partie de WAYI ! Les bons plats de Cotonou et d'Abomey-Calavi t'attendent toujours, livrés <b>bien chauds</b> à ta porte, et de nouveaux restaurants et de nouveaux plats arrivent chaque semaine."
        : "Ton compte est prêt. Désormais, les bons plats de Cotonou et d'Abomey-Calavi viennent à toi : tu choisis, tu commandes, et ton repas arrive <b>bien chaud</b>, directement à ta porte.")
      + p((existing ? 'Une seule petite chose à faire pour en profiter pleinement :' : 'Pour profiter pleinement de WAYI, il te reste une seule petite chose à faire :') + ' <b>activer tes notifications</b>. Tu seras prévenu à chaque étape de ta commande (acceptée, en préparation, livreur en route, arrivé), et tu recevras en premier nos nouveaux plats, nos offres et les nouvelles fonctionnalités.')
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 16px;background:${SOFT};border-radius:16px;"><tr><td style="padding:18px 18px 4px;">
          <div style="${FONT}font-size:15px;font-weight:800;color:${BRAND_DARK};margin-bottom:12px;">Activer les notifications en 30 secondes</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${step(1, 'Connecte-toi à WAYI', 'Sur <a href="' + SITE + '" style="color:' + BRAND + ';text-decoration:none;font-weight:700;">wayibenin.com</a> ou dans l\'application WAYI, avec ton e-mail et ton mot de passe.')}
            ${step(2, 'Touche « Activer »', 'Un petit message « Active les notifications » apparaît en bas de l\'écran : touche <b>Activer</b>.')}
            ${step(3, 'Choisis « Autoriser »', 'Ton téléphone te demande la permission : réponds <b>Autoriser</b>. C\'est tout, ton téléphone sonnera même écran verrouillé.')}
          </table></td></tr></table>`
      + small('Sur iPhone : ouvre wayibenin.com dans Safari, touche Partager puis « Sur l\'écran d\'accueil », ouvre WAYI depuis la nouvelle icône, puis active les notifications.')
      + `<div style="height:10px"></div>` + button('Je me connecte et j\'active', SITE)
      + small(existing ? 'Bon appétit, et merci pour ta confiance !' : 'Bon appétit, et bienvenue dans la famille WAYI !'),
  });
};

// Affiche du restaurant partenaire : bienvenue + affiche jointe (PNG et PDF)
const restaurantPoster = ({ name, restaurant, png, pdf }) => layout({
  preheader: `Votre affiche ${restaurant} x WAYI est prête à partager`,
  body: title(`Bienvenue sur WAYI, ${esc(restaurant)} !`)
    + hello(name)
    + p(`Votre restaurant est maintenant en ligne sur WAYI. Merci pour votre confiance, nous sommes ravis de vous compter parmi nos partenaires.`)
    + p(`Voici votre <b>affiche personnalisée</b>, avec votre logo et vos plats : elle est jointe à ce message (en image et en PDF). Partagez-la à vos clients, en statut WhatsApp, sur vos réseaux, ou imprimez-la et collez-la dans votre restaurant. Vos clients, même à distance, scannent le QR code et commandent vos plats sur WAYI : nous les livrons bien chauds.`)
    + (png ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;"><tr><td align="center"><img src="${png}" width="420" alt="Affiche ${esc(restaurant)} x WAYI" style="display:block;width:100%;max-width:420px;height:auto;border:0;border-radius:16px;box-shadow:0 8px 24px rgba(21,24,31,.12);"></td></tr></table>` : '')
    + infoBox([['Votre espace restaurant', 'admin.wayibenin.com'], ['Notifications', 'Activer puis Autoriser'], ['Disponibilité', 'Ouvert / Fermé']])
    + p(`Pensez à activer les notifications dans votre espace pour recevoir les commandes en temps réel, et à passer votre restaurant sur <b>Ouvert</b> quand vous êtes disponible, <b>Fermé</b> sinon.`)
    + button('Ouvrir mon espace restaurant', 'https://admin.wayibenin.com')
    + (pdf ? small(`Version à imprimer : <a href="${pdf}" style="color:${BRAND};">télécharger l'affiche en PDF</a>.`) : '')
    + small("Une question ? Répondez simplement à cet e-mail ou écrivez-nous sur WhatsApp au 01 96 02 30 78."),
});

// Logo manquant : l'affiche ne peut pas etre generee sans lui
const restaurantLogoNeeded = ({ name, restaurant }) => layout({
  preheader: 'Il nous manque votre logo pour créer votre affiche WAYI',
  body: title('Il nous manque votre logo')
    + hello(name)
    + p(`Nous préparons l'affiche WAYI de <b>${esc(restaurant)}</b>, à partager avec vos clients. Pour la créer, nous avons besoin du <b>logo de votre restaurant</b>.`)
    + p(`Ajoutez-le depuis votre espace restaurant (admin.wayibenin.com, rubrique de votre restaurant), ou envoyez-le-nous en image sur WhatsApp au 01 96 02 30 78, en la meilleure qualité possible. Votre affiche vous sera envoyée dès réception.`)
    + button('Ajouter mon logo', 'https://admin.wayibenin.com'),
});

module.exports = { restaurantPoster, restaurantLogoNeeded, welcomeClient, layout, wrap, title, p, small, codeBox, infoBox, button, verificationCode, passwordReset, welcomeAccount, orderConfirmed, orderDelivered, orderCancelled, weeklyMenu, channelInvite, sundayFeast, newYearFeast, SITE };
