// ============================================================
// PLAN B Bar-Restaurant : compte restaurant cree le 23/12/2026.
// Houeyiho (Cotonou), en face du CEG Houeyiho.
// Formule Aholou (20 plats), la plus grande : restaurant tres rentable (choix du 23/12/2026).
// Mot de passe : genere par le serveur a la creation et envoye par e-mail
// a planb@wayibenin.com (copie a contact@wayibenin.com) ; aucun mot de passe ici.
// Les 5 premiers plats (chawarma viande, riz poisson frit, riz aileron frit,
// riz frites/alloco poisson frit, monyo au poisson) ont ete ajoutes depuis le dashboard.
// Version 2 (23/12/2026) : 15 plats de la carte, caches aux clients (available: false)
// jusqu'a l'arrivee de leurs photos.
// ============================================================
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
  menuVersion: 2,
  // Numero public du restaurant (fiche Google)
  phones: ['+229 01 59 40 30 57'],
};

const ACCOUNT = {
  id: 'merchant-plan-b',
  email: 'planb@wayibenin.com',
  name: 'PLAN B Bar-Restaurant',
  copyTo: 'contact@wayibenin.com',
};

// [id, moment, categorie, nom, prix, gout, description]
const PLATS = [
  ['attieke-alloco-poisson-frit', 'dejeuner', 'plats_locaux', 'Attiéké alloco poisson frit', 2000, 'sale', 'Attiéké, alloco et poisson frit.'],
  ['riz-frites-alloco-aileron-frit', 'dejeuner', 'plats_locaux', 'Riz frites/alloco aileron frit', 2500, 'sale', 'Riz, frites ou alloco, ailerons de poulet frits.'],
  ['riz-aileron-braise', 'diner', 'grillades', 'Riz aileron braisé', 2500, 'epice', 'Riz et ailerons de poulet braisés.'],
  ['riz-poisson-braise', 'diner', 'grillades', 'Riz poisson braisé', 2500, 'epice', 'Riz et poisson braisé.'],
  ['sauce-gboman-poisson-fromage', 'dejeuner', 'plats_locaux', 'Sauce gboman poisson et fromage', 2500, 'sale', 'Sauce gboman au poisson et au fromage, pâte blanche ou noire.'],
  ['attieke-alloco-aileron', 'dejeuner', 'plats_locaux', 'Attiéké alloco aileron', 2000, 'sale', 'Attiéké, alloco et ailerons de poulet.'],
  ['attieke-alloco-aileron-braise', 'diner', 'grillades', 'Attiéké alloco aileron braisé', 3000, 'epice', 'Attiéké, alloco et ailerons de poulet braisés.'],
  ['attieke-alloco-poisson-braise', 'diner', 'grillades', 'Attiéké alloco poisson braisé', 3000, 'epice', 'Attiéké, alloco et poisson braisé.'],
  ['riz-frites-alloco-aileron-braise', 'diner', 'grillades', 'Riz frites/alloco aileron braisé', 3000, 'epice', 'Riz, frites ou alloco, ailerons de poulet braisés.'],
  ['riz-frites-alloco-poisson-braise', 'diner', 'grillades', 'Riz frites/alloco poisson braisé', 3000, 'epice', 'Riz, frites ou alloco, poisson braisé.'],
  ['spaghetti-saucisses', 'diner', 'burgers', 'Spaghetti saucisses', 1000, 'sale', 'Spaghetti sautés aux saucisses.'],
  ['indomie-saucisses', 'diner', 'burgers', 'Indomie saucisses', 1000, 'sale', 'Nouilles Indomie sautées aux saucisses.'],
  ['spaghetti-omelettes', 'petit_dejeuner', 'burgers', 'Spaghetti omelettes', 1000, 'sale', 'Spaghetti sautés avec omelette.'],
  ['indomie-omelettes', 'petit_dejeuner', 'burgers', 'Indomie omelettes', 1000, 'sale', 'Nouilles Indomie sautées avec omelette.'],
  ['spaghetti-viande-hachee', 'diner', 'burgers', 'Spaghetti viande hachée', 1200, 'sale', 'Spaghetti sautés à la viande hachée.'],
];

// Plats dont la photo est arrivee (fichier dans le site client : /plats/plan-b/<slug>.jpg).
// Un plat de cette liste est montre aux clients avec sa photo ; les autres restent caches.
const SITE = 'https://www.wayibenin.com';
const PHOTOS = ['attieke-alloco-poisson-frit', 'indomie-saucisses', 'spaghetti-omelettes', 'indomie-omelettes', 'spaghetti-saucisses'];

const DISHES = PLATS.map(([slug, period, category, name, price, taste, desc]) => {
  const ready = PHOTOS.includes(slug);
  return {
    id: `planb-${slug}`, restaurantId: RESTAURANT.id, name, desc, price, period, category, taste,
    image: ready ? `${SITE}/plats/plan-b/${slug}.jpg` : null, photoReady: ready, label: null, available: ready, since: 2,
  };
});

module.exports = { RESTAURANT, DISHES, ACCOUNT };
