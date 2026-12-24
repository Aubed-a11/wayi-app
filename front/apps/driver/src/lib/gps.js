// ============================================================
// WAYI Livreur - suivi GPS
// Dans l'application mobile : le suivi continue meme ecran eteint ou appli
// en arriere-plan (notification permanente "WAYI Livreur en ligne"),
// sinon le client et le restaurant perdent le livreur sur la carte.
// Sur le web : suivi classique du navigateur (s'arrete en arriere-plan).
// ============================================================
import { registerPlugin } from '@capacitor/core';
import { isNative } from './native';

const BackgroundGeolocation = isNative ? registerPlugin('BackgroundGeolocation') : null;

// onPosition({ latitude, longitude }), onError(message). Renvoie une fonction d'arret.
export function watchPosition(onPosition, onError) {
  if (BackgroundGeolocation) {
    let id = null; let stopped = false;
    BackgroundGeolocation.addWatcher({
      backgroundTitle: 'WAYI Livreur en ligne',
      backgroundMessage: 'Ta position est partagée avec le client et le restaurant pendant la livraison.',
      requestPermissions: true,
      stale: false,
      distanceFilter: 10,
    }, (loc, err) => {
      if (err) {
        if (err.code === 'NOT_AUTHORIZED') {
          onError("WAYI n'a pas accès à ta position. Autorise la localisation « Toujours » dans les réglages.");
          if (window.confirm('Ouvrir les réglages pour autoriser la localisation ?')) BackgroundGeolocation.openSettings();
        } else onError("Impossible d'obtenir ta position GPS.");
        return;
      }
      if (loc) onPosition({ latitude: loc.latitude, longitude: loc.longitude });
    }).then((wid) => { id = wid; if (stopped) BackgroundGeolocation.removeWatcher({ id }); });
    return () => { stopped = true; if (id) BackgroundGeolocation.removeWatcher({ id }); };
  }

  if (!navigator.geolocation) { onError(gpsMessage({ code: 0 })); return () => {}; }
  let fails = 0;
  const wid = navigator.geolocation.watchPosition(
    (pos) => { fails = 0; onPosition({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }); },
    (err) => {
      // Un délai dépassé pendant le suivi n'est pas grave : le navigateur réessaie tout seul.
      if (err && err.code === 3 && ++fails < 4) return;
      onError(gpsMessage(err));
    },
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 },
  );
  return () => navigator.geolocation.clearWatch(wid);
}

// Navigateurs intégrés (WhatsApp, Facebook, Instagram...) : la localisation y est souvent bloquée.
export function inAppBrowser() {
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|FB_IAB|Instagram|Messenger|WhatsApp|Line\//i.test(ua);
}

// Message clair selon la vraie cause de l'échec.
export function gpsMessage(err) {
  if (!window.isSecureContext) return "La localisation ne marche que sur https://driver.wayibenin.com. Ouvre ce lien dans Chrome.";
  if (inAppBrowser()) return "Tu es dans le navigateur de WhatsApp ou Facebook, qui bloque la position. Ouvre driver.wayibenin.com directement dans Chrome (menu ⋮ puis « Ouvrir dans Chrome »).";
  if (!err || err.code === 0) return "Ce navigateur ne donne pas la position. Ouvre driver.wayibenin.com dans Chrome.";
  if (err.code === 1) return "WAYI n'a pas le droit d'utiliser ta position. Dans Chrome, touche le cadenas à gauche de l'adresse, puis Autorisations, puis Position : choisis « Autoriser ». Recharge ensuite la page.";
  if (err.code === 2) return "Ton téléphone ne trouve pas ta position. Active la Localisation (GPS) dans les réglages rapides du téléphone, puis réessaie.";
  return "Ta position met trop de temps à arriver. Active la Localisation du téléphone, sors à l'air libre ou près d'une fenêtre, puis réessaie.";
}

// Position unique, robuste : GPS précis d'abord, puis position réseau (plus rapide à l'intérieur).
export function getPositionOnce(quick = false) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject({ code: 0 });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      (err) => {
        if (err && err.code === 1) return reject(err);
        navigator.geolocation.getCurrentPosition(
          (p) => resolve(p.coords),
          (err2) => reject(err2 || err),
          { enableHighAccuracy: false, timeout: quick ? 6000 : 20000, maximumAge: 300000 },
        );
      },
      { enableHighAccuracy: true, timeout: quick ? 6000 : 15000, maximumAge: 60000 },
    );
  });
}
