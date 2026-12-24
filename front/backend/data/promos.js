// ============================================================
// WAYI - Codes promo (a modifier ici, puis redeployer le serveur)
//   code             ce que le client tape a l'inscription (majuscules ou minuscules)
//   percent          reduction en % sur le prix des plats de la PREMIERE commande
//   deliveryPercent  reduction en % sur les frais de livraison...
//   deliveryOrders   ...des N premieres commandes (0 ou absent = pas de reduction livraison)
//   maxDiscount      plafond de la reduction en FCFA par commande (null = pas de plafond)
//   active           false pour desactiver le code sans le supprimer
//   expiresAt        date limite (null = sans limite), ex : '2027-03-31'
// Une commande annulee ne compte pas : la reduction reste pour la suivante.
// WAYI prend la reduction a sa charge : le restaurant touche le prix complet
// et le livreur ses frais de livraison complets.
// ============================================================
module.exports = [
  {
    code: 'WAYI20', percent: 20, deliveryPercent: 20, deliveryOrders: 3,
    maxDiscount: null, active: true, expiresAt: null,
    label: '-20 % sur les plats de ta première commande et -20 % sur la livraison de tes 3 premières commandes',
  },
];
