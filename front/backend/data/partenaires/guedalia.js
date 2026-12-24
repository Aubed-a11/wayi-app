// ============================================================
// Guédalia Restaurant : fiche et 15 plats de sa carte (formule Ahossi),
// prix de la carte du restaurant. Remis sur la plateforme le 14/12/2026
// avec ses nouvelles photos (dossier public/plats/guedalia du site client).
// Identifiants stables : l'insertion ne cree jamais de doublon.
// ============================================================
const SITE = process.env.PUBLIC_SITE_URL || 'https://www.wayibenin.com';
// Nouvelles photos des plats (14/12/2026), servies par le site client
const IMG = (slug) => `${SITE}/plats/guedalia/${slug}.jpg`;

const RESTAURANT = {
  id: 'resto-guedalia',
  name: 'Guédalia Restaurant',
  tagline: 'Spécialités africaines et grillades au feu',
  // Ancienne phrase remplacee au demarrage si elle n'a pas ete modifiee depuis
  oldTaglines: ['Salades, chawarmas, grillades, pizzas et spécialités africaines'],
  logo: `${SITE}/restaurants/guedalia.jpg`,
  zone: 'Abomey-Calavi, face Université Le Faucon',
  // Position approchee (secteur du campus d'Abomey-Calavi), a affiner avec le point GPS exact
  lat: 6.441, lng: 2.352,
  // Ancienne position par defaut, remplacee au demarrage si elle n'a pas ete modifiee depuis
  oldPositions: [[6.3654, 2.4183]],
  prepTime: '25-35',
  // Formule du contrat de partenariat (article 4).
  // 24/12/2026 : passe en Ahovi (5 plats), restaurant peu actif ; PLAN B est mis en avant.
  plan: 'ahovi',
  // Rotation chaque lundi par moment de la journee (voir rotationQuota)
  rotationBalanced: true,
  // Ordre de passage : chaque semaine melange plats en sauce, grillades et douceurs
  rotationOrder: ['poulet-yassa', 'sauce-arachide', 'poulet-bicyclette', 'degue-raisin',
    'poulet-kedjenou', 'sauce-gombo', 'poisson-grille', 'jus-gingembre',
    'sauce-legumes', 'choukouya-mouton', 'bomiwo-poulet', 'couscous-royal',
    'monyo', 'choukouya-poulet', 'lapin-grille'].map(s => `guedalia-${s}`),
  menuVersion: 3,
  // Au moins 3 choix au petit-dejeuner, au dejeuner et au diner chaque semaine (demande du 23/12/2026)
  // Formule Ahovi (24/12/2026) : 5 plats en ligne par semaine
  weeklyDishes: 5,
  rotationQuota: { petit_dejeuner: 1, dejeuner: 2, diner: 2 },
};

// Compte de connexion de l'espace restaurant (mot de passe transmis au proprietaire,
// seule son empreinte chiffree est ici ; a changer depuis l'espace restaurant)
const ACCOUNT = {
  id: 'merchant-guedalia',
  email: 'guedalia@wayibenin.com',
  name: 'Guédalia Restaurant',
  passwordHash: '$2a$10$MG0VKUtsqgcdMzTRdnu7R.stm0GQxArd3kZSzTdM017g6YYJlUN0C',
};

const ACC = "Accompagnement au choix : frites, alloco, attiéké, riz, pâte, akassa, piron, couscous, pommes vapeur ou purée.";

// [slug, periode, categorie, nom, prix, gout, label, description]
const PLATS = [
  ['poulet-bicyclette', 'diner', 'grillades', 'Poulet bicyclette entier grillé', 4500, 'sale', 'braise', `Poulet bicyclette entier, grillé au feu. ${ACC}`],
  ['choukouya-mouton', 'diner', 'grillades', 'Choukouya mouton', 4500, 'epice', 'braise', `Mouton grillé à la béninoise, oignon et piment. ${ACC}`],
  ['poisson-grille', 'diner', 'grillades', 'Poisson entier grillé BBQ', 5000, 'sale', 'ocean', `Carpe rouge, bar, dorade ou tilapia, grillé sauce barbecue. ${ACC}`],
  ['poulet-yassa', 'dejeuner', 'plats_locaux', 'Poulet yassa', 4000, 'sale', 'terroir', `Poulet mariné au citron et aux oignons fondants. ${ACC}`],
  ['poulet-kedjenou', 'dejeuner', 'plats_locaux', 'Poulet kédjénou', 4000, 'epice', 'terroir', `Poulet mijoté à l'étouffée avec ses légumes. ${ACC}`],
  ['sauce-arachide', 'dejeuner', 'plats_locaux', "Sauce d'arachide", 3500, 'sale', 'terroir', `Sauce onctueuse à la pâte d'arachide. ${ACC}`],
  ['sauce-gombo', 'dejeuner', 'plats_locaux', 'Sauce gombo, crincrin royal', 3500, 'sale', 'terroir', `Sauce gombo et crincrin, version royale. ${ACC}`],
  ['couscous-royal', 'diner', 'plats_locaux', 'Couscous royal', 4000, 'sale', 'terroir', 'Couscous au mouton et aux légumes.'],
  // Ajoutes le 26/11/2026 pour la formule Ahossi (15 plats)
  ['sauce-legumes', 'dejeuner', 'plats_locaux', 'Sauce légumes', 3500, 'sale', 'terroir', `Gboman, tchiayo et amanvivê, la sauce feuille de chez nous. ${ACC}`, 2],
  ['monyo', 'dejeuner', 'plats_locaux', 'Monyo', 3500, 'epice', 'terroir', `Sauce crue tomate, oignon et piment, servie avec son poisson ou sa viande. ${ACC}`, 2],
  ['bomiwo-poulet', 'dejeuner', 'plats_locaux', 'Bomiwô au poulet entier', 4000, 'sale', 'terroir', 'Pâte rouge de maïs à la tomate, servie avec un poulet entier.', 2],
  ['choukouya-poulet', 'diner', 'grillades', 'Choukouya poulet', 4500, 'epice', 'braise', `Poulet grillé à la béninoise, oignon et piment. ${ACC}`, 2],
  ['lapin-grille', 'diner', 'grillades', 'Lapin grillé sauce BBQ', 4000, 'sale', 'braise', `Lapin grillé, nappé de sauce barbecue. ${ACC}`, 2],
  ['degue-raisin', 'gouter', 'plats_locaux', 'Dêguê au raisin', 1000, 'sucre', 'fraicheur', 'Dêguê frais au yaourt et aux raisins secs.'],
  ['jus-gingembre', 'gouter', 'boissons', 'Jus de gingembre', 1000, 'epice', 'fraicheur', 'Jus de gingembre naturel, bien relevé.'],
  // Ajoutes le 23/12/2026 depuis la carte complete du restaurant (petit-dejeuner, pates, fast-food, grillades)
  ['spaghetti-omelette', 'petit_dejeuner', 'burgers', 'Spaghetti sauté et omelette', 1000, 'sale', 'terroir', 'Spaghetti sautés, servis avec une omelette.', 3],
  ['crepe-salee', 'petit_dejeuner', 'burgers', 'Crêpe salée', 1000, 'sale', 'fraicheur', 'Crêpe garnie de poulet et de sauce crémeuse.', 3],
  ['yaourt-acajou', 'petit_dejeuner', 'plats_locaux', "Yaourt aux noisettes d'acajou", 1000, 'sucre', 'fraicheur', "Yaourt frais, noix de cajou et banane.", 3],
  ['crepe-choco', 'petit_dejeuner', 'burgers', 'Crêpe chocolat', 1000, 'sucre', 'fraicheur', 'Crêpe nappée de sauce au chocolat.', 3],
  ['sauce-poissons', 'dejeuner', 'plats_locaux', 'Sauce poissons entiers frais', 5000, 'sale', 'ocean', `Poissons entiers frais mijotés dans leur sauce. ${ACC}`, 3],
  ['spaghetti-boulettes', 'dejeuner', 'burgers', 'Spaghetti aux boulettes de viande', 2500, 'sale', 'terroir', 'Spaghetti, boulettes de viande et sauce tomate.', 3],
  ['spaghetti-guedalia', 'dejeuner', 'burgers', 'Spaghetti maison', 3000, 'epice', 'terroir', 'Spaghetti sautés à la viande de bœuf et aux légumes.', 3],
  ['penne-forestiere', 'dejeuner', 'burgers', 'Penne forestière', 2500, 'sale', 'terroir', 'Penne à la crème et aux champignons, émincé de poulet.', 3],
  ['brochette-guedalia', 'diner', 'grillades', 'Brochette maison', 5500, 'epice', 'braise', `Brochettes de poulet, de viande et de légumes. ${ACC}`, 3],
  ['capitaine-forestiere', 'diner', 'plats_locaux', 'Capitaine forestière', 4500, 'sale', 'ocean', `Filet de capitaine, sauce crémeuse aux champignons. ${ACC}`, 3],
  ['pizza-guedalia', 'diner', 'burgers', 'Pizza maison', 5000, 'sale', 'braise', 'Viande hachée, poulet, crème fraîche, poivron, oignon, maïs doux, olives, thon et jambon.', 3],
  ['chawarma-guedalia', 'diner', 'burgers', 'Chawarma maison', 2500, 'epice', 'braise', 'Chawarma poulet et viande steak.', 3],
  ['jus-orange', 'gouter', 'boissons', "Jus d'orange", 1000, 'sucre', 'fraicheur', "Jus d'orange naturel pressé.", 3],
  ['crepe-sucre', 'gouter', 'burgers', 'Crêpe au sucre', 1000, 'sucre', 'fraicheur', 'Crêpe dorée, saupoudrée de sucre.', 3],
];

const DISHES = PLATS.map(([slug, period, category, name, price, taste, label, desc, since = 1]) => ({
  since, id: `guedalia-${slug}`, restaurantId: RESTAURANT.id, period, category, name, price, taste, label, desc, image: IMG(slug),
}));

module.exports = { RESTAURANT, DISHES, ACCOUNT };
