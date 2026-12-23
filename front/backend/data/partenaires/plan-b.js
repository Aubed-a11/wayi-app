// ============================================================
// PLAN B Bar-Restaurant : compte restaurant cree le 23/12/2026.
// Houeyiho (Cotonou), en face du CEG Houeyiho.
// Le depot est public : le nom du responsable et son numero sont saisis dans l'admin, pas ici.
// Premier mois offert sur la formule Ahovi, puis le restaurant choisit sa formule.
// Le menu sera ajoute par le restaurant depuis son espace (ou par WAYI).
// Mot de passe : genere par le serveur a la creation et envoye par e-mail
// a planb@wayibenin.com (copie a contact@wayibenin.com) ; aucun mot de passe ici.
// ============================================================
const SITE = process.env.PUBLIC_SITE_URL || 'https://www.wayibenin.com';

const RESTAURANT = {
  id: 'resto-plan-b',
  name: 'PLAN B Bar-Restaurant',
  tagline: 'Bar-restaurant à Houéyiho',
  logo: null,
  zone: 'Houéyiho, en face du CEG Houéyiho, Cotonou',
  // Position Google Maps de PLAN B Bar-Restaurant
  lat: 6.3671326, lng: 2.392908,
  prepTime: '25-35',
  plan: 'ahovi',
  // Numero public du restaurant (fiche Google) ; le second est saisi dans l'admin
  phones: ['+229 01 59 40 30 57'],
};

const ACCOUNT = {
  id: 'merchant-plan-b',
  email: 'planb@wayibenin.com',
  name: 'PLAN B Bar-Restaurant',
  copyTo: 'contact@wayibenin.com',
};

const DISHES = [];

module.exports = { RESTAURANT, DISHES, ACCOUNT };
