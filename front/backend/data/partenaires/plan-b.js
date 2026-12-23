// ============================================================
// PLAN B Bar-Restaurant : compte restaurant cree le 23/12/2026.
// Houeyiho (Cotonou), en face du CEG Houeyiho.
// Formule Aholou (20 plats), la plus grande : restaurant tres rentable (choix du 23/12/2026).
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
  plan: 'aholou',
  // Numeros du restaurant (les deux sont gardes)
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
