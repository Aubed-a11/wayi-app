import 'dart:async';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'api.dart';

/// Firebase Cloud Messaging : le telephone sonne meme quand l'appli est
/// completement fermee. Le serveur envoie la notification a Google, qui la
/// livre au telephone. Si l'appli a ete construite sans la configuration
/// Firebase (google-services.json), tout reste sur la boite interne (Push).
class Fcm {
  static bool ready = false;
  static String? _token;
  static StreamSubscription<String>? _refresh;

  /// Appele quand l'utilisateur touche une notification (type, orderId)
  static void Function(String type, String? orderId)? onOpen;

  static Future<void> init() async {
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(_background);
      FirebaseMessaging.onMessageOpenedApp.listen(_open);
      final first = await FirebaseMessaging.instance.getInitialMessage();
      if (first != null) Future.delayed(const Duration(seconds: 2), () => _open(first));
      ready = true;
    } catch (_) {
      ready = false; // appli construite sans Firebase : la boite interne suffit
    }
  }

  static void _open(RemoteMessage m) {
    final type = (m.data['type'] ?? '').toString();
    final id = (m.data['orderId'] ?? '').toString();
    onOpen?.call(type, id.isEmpty ? null : id);
  }

  /// Compte connecte : autorisation, puis envoi du jeton du telephone au serveur
  static Future<void> register() async {
    if (!ready) return;
    try {
      final fm = FirebaseMessaging.instance;
      await fm.requestPermission(alert: true, badge: true, sound: true);
      _token = await fm.getToken();
      if (_token != null) await Api.instance.post('/devices', {'token': _token});
      await _refresh?.cancel();
      _refresh = fm.onTokenRefresh.listen((t) async {
        _token = t;
        try { await Api.instance.post('/devices', {'token': t}); } catch (_) {}
      });
    } catch (_) {}
  }

  /// Deconnexion : ce telephone ne recoit plus les alertes de ce compte
  static Future<void> unregister() async {
    if (!ready) return;
    await _refresh?.cancel();
    _refresh = null;
    final t = _token;
    _token = null;
    if (t != null) {
      try { await Api.instance.delete('/devices', {'token': t}); } catch (_) {}
    }
    try { await FirebaseMessaging.instance.deleteToken(); } catch (_) {}
  }

  /// Jeton enregistre sur le serveur : le systeme affiche lui-meme les alertes
  static bool get active => ready && _token != null;
}

// Appli fermee : Android affiche lui-meme la notification envoyee par le serveur
@pragma('vm:entry-point')
Future<void> _background(RemoteMessage message) async {}
