import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import '../../core/actions.dart';
import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/icons.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/ui.dart';
import '../client/map_widgets.dart';
import '../espaces/account_sheet.dart';
import '../espaces/pro_ui.dart';
import 'gps_share.dart';

/// Espace livreur : en ligne / hors ligne, courses proposees, course en cours, gains
class DriverHome extends StatefulWidget {
  const DriverHome({super.key});
  @override
  State<DriverHome> createState() => _DriverHomeState();
}

class _DriverHomeState extends State<DriverHome> with WidgetsBindingObserver {
  final _gps = GpsShare();
  Map<String, dynamic>? _d;
  String? _error;
  String? _gpsError;
  bool _busy = false;
  Timer? _poll;
  Timer? _tick;
  String? _lastPingId;
  LatLng? _me;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
    _poll = Timer.periodic(const Duration(seconds: 5), (_) => _load());
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (_ping != null && mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    _tick?.cancel();
    _gps.stop();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _load();
  }

  Map<String, dynamic> get _driver => ((_d?['driver'] as Map?) ?? const {}).cast<String, dynamic>();
  Map<String, dynamic> get _stats => ((_d?['stats'] as Map?) ?? const {}).cast<String, dynamic>();
  Map<String, dynamic>? get _ping => (_d?['incomingPing'] as Map?)?.cast<String, dynamic>();
  Map<String, dynamic>? get _active => (_d?['activeDelivery'] as Map?)?.cast<String, dynamic>();
  String get _status => asStr(_driver['status'], 'offline');
  bool get _online => _status == 'available' || _status == 'busy';

  Future<void> _load() async {
    try {
      final d = await Api.instance.get('/drivers/dashboard');
      if (!mounted) return;
      final ping = (d['incomingPing'] as Map?)?['orderId']?.toString();
      if (ping != null && ping != _lastPingId) {
        HapticFeedback.heavyImpact();
        SystemSound.play(SystemSoundType.alert);
      }
      _lastPingId = ping;
      setState(() { _d = d; _error = null; });
      final status = asStr((d['driver'] as Map?)?['status']);
      if ((status == 'available' || status == 'busy') && !_gps.active) _startGps();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _startGps() async {
    final err = await _gps.start((p) {
      if (mounted) setState(() => _me = LatLng(p.latitude, p.longitude));
    });
    if (mounted) setState(() => _gpsError = err);
  }

  Future<void> _toggleOnline() async {
    if (_busy) return;
    setState(() { _busy = true; _gpsError = null; });
    try {
      if (!_online) {
        final err = await GpsShare.ensurePermission();
        if (err != null) { setState(() => _gpsError = err); return; }
        final p = await GpsShare.current();
        if (p == null) { setState(() => _gpsError = 'Position GPS introuvable. Sors un peu à découvert et réessaie.'); return; }
        await Api.instance.put('/drivers/status', {'status': 'available', 'lat': p.latitude, 'lng': p.longitude});
        _me = LatLng(p.latitude, p.longitude);
        await _startGps();
      } else {
        await Api.instance.put('/drivers/status', {'status': 'offline'});
        await _gps.stop();
      }
      await _load();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _act(String path, String ok) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await Api.instance.put(path);
      if (mounted) toast(context, ok);
      await _load();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
      await _load();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _logout() async {
    try { await Api.instance.put('/drivers/status', {'status': 'offline'}); } catch (_) {}
    await _gps.stop();
    if (mounted) await context.read<Session>().logout();
  }

  @override
  Widget build(BuildContext context) {
    if (_d == null) {
      return Scaffold(body: Center(child: _error != null ? Padding(padding: const EdgeInsets.all(24), child: Notice(_error!)) : const CircularProgressIndicator(color: C.brand)));
    }
    final v = (_driver['vehicle'] as Map?) ?? const {};
    final pending = _driver['pendingApproval'] == true;
    final suspended = _driver['suspended'] == true;
    final recent = ((_d?['recentDeliveries'] as List?) ?? []).whereType<Map>().toList();
    final name = asStr(_driver['name'], 'Livreur');
    return Scaffold(
      backgroundColor: const Color(0xFFF6F7F9),
      body: RefreshIndicator(
        color: C.brand,
        onRefresh: _load,
        child: ListView(padding: EdgeInsets.zero, children: [
          ProHero(
            dark: !_online,
            leading: HeroAvatar(name),
            overline: _online ? (_status == 'busy' ? 'En course' : 'En ligne') : 'Hors ligne',
            title: name,
            subtitle: [_vehicleLabel(asStr(v['type'])), asStr(v['plate'])].where((x) => x.isNotEmpty).join(' · '),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(999)),
                child: Row(children: [
                  const Icon(Ic.star, size: 14, color: Color(0xFFF2A50D)),
                  const SizedBox(width: 4),
                  Text(asNum(_stats['rating'], 5).toStringAsFixed(1), style: font(size: 13, weight: FontWeight.w800)),
                ]),
              ),
              const SizedBox(width: 8),
              HeroIconButton(icon: Ic.user, tooltip: 'Mon compte', onTap: () => showAccountSheet(context, passwordPath: '/drivers/me/password', onLogout: _logout)),
            ]),
            bottom: Column(children: [
              _OnlineSwitch(online: _online, busy: _busy, status: _status, disabled: suspended, onTap: _toggleOnline),
              const SizedBox(height: 12),
              Row(children: [
                HeroStat(value: fcfa(asNum(_stats['todayEarnings'])), label: "Gains aujourd'hui", icon: Ic.coins, highlight: true),
                const SizedBox(width: 8),
                HeroStat(value: '${asNum(_stats['todayDeliveries']).toInt()}', label: 'Courses', icon: Ic.route),
              ]),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 40),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (_gpsError != null) ...[Notice(_gpsError!), const SizedBox(height: 12)],
              if (suspended) ...[
                Notice(pending
                    ? "Ton compte est en attente de validation par l'équipe WAYI. Tu pourras passer en ligne dès qu'il sera activé."
                    : "Ton compte est suspendu pour le moment. Contacte l'équipe WAYI."),
                const SizedBox(height: 12),
              ],
              if (_ping != null && _active == null) ...[_pingCard(_ping!), const SizedBox(height: 4)],
              if (_active != null) ...[_activeCard(_active!), const SizedBox(height: 4)],
              if (_active == null && _ping == null) _waitingCard(),
              ProSection('Mes gains'),
              Row(children: [
                ProStat(icon: Ic.wallet, tone: C.success, value: fcfa(asNum(_stats['monthlyEarnings'])), label: 'Ce mois'),
                const SizedBox(width: 10),
                ProStat(icon: Ic.trophy, tone: const Color(0xFF8B5CF6), value: '${asNum(_stats['totalDeliveries']).toInt()}', label: 'Courses au total'),
              ]),
              ProSection('Dernières livraisons', count: recent.isEmpty ? null : '${recent.length}'),
              if (recent.isEmpty)
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: cardBox(radius: 20),
                  child: Row(children: [
                    const Icon(Ic.bike, color: C.muted),
                    const SizedBox(width: 12),
                    Expanded(child: Text('Tes courses terminées apparaîtront ici, avec ce que tu as gagné.', style: small(C.ink2))),
                  ]),
                )
              else
                Container(
                  decoration: cardBox(radius: 20),
                  clipBehavior: Clip.antiAlias,
                  child: Column(children: [
                    for (var i = 0; i < recent.length; i++) ...[
                      if (i > 0) const Divider(height: 1, indent: 68),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                        child: Row(children: [
                          Container(width: 42, height: 42, decoration: BoxDecoration(color: C.successSoft, borderRadius: BorderRadius.circular(13)), child: const Icon(Ic.check, size: 18, color: C.success)),
                          const SizedBox(width: 12),
                          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(asStr(recent[i]['restaurantName']), style: font(size: 14.5, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
                            Text(dateOf(asStr(recent[i]['deliveredAt'], asStr(recent[i]['createdAt']))), style: small()),
                          ])),
                          Text('+${fcfa((asNum(recent[i]['deliveryFee']) * 0.8).round())}', style: font(size: 14.5, weight: FontWeight.w800, color: C.success)),
                        ]),
                      ),
                    ],
                  ]),
                ),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _waitingCard() => Container(
        padding: const EdgeInsets.all(18),
        decoration: cardBox(radius: 22),
        child: Row(children: [
          Container(
            width: 52, height: 52,
            decoration: BoxDecoration(color: _online ? C.brandSoft : C.surface, borderRadius: BorderRadius.circular(16)),
            child: _online
                ? const Padding(padding: EdgeInsets.all(15), child: CircularProgressIndicator(strokeWidth: 2.4, color: C.brand))
                : const Icon(Ic.power, color: C.muted),
          ),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_online ? 'En attente d\'une course' : 'Tu es hors ligne', style: font(size: 15.5, weight: FontWeight.w800)),
            const SizedBox(height: 3),
            Text(_online ? "Garde l'appli ouverte ou en arrière-plan : une alerte sonne dès qu'une course arrive." : 'Passe en ligne pour recevoir les courses des restaurants proches.', style: small()),
          ])),
        ]),
      );

  String _vehicleLabel(String t) => {'moto': 'Moto', 'velo': 'Vélo', 'voiture': 'Voiture', 'tricycle': 'Tricycle'}[t] ?? t;

  Widget _pingCard(Map<String, dynamic> p) {
    final exp = DateTime.tryParse(asStr(p['expiresAt']));
    final left = exp?.difference(DateTime.now()).inSeconds.clamp(0, 999);
    final total = asNum(p['timeoutSeconds'], 20).toDouble();
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF2A2F3A), Color(0xFF15181F)]),
        borderRadius: BorderRadius.circular(24),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.25), blurRadius: 24, offset: const Offset(0, 10))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(color: C.brand, borderRadius: BorderRadius.circular(999)),
            child: Text('Nouvelle course', style: font(size: 12, weight: FontWeight.w800, color: Colors.white)),
          ),
          const Spacer(),
          if (left != null)
            SizedBox(
              width: 46, height: 46,
              child: Stack(alignment: Alignment.center, children: [
                CircularProgressIndicator(value: total > 0 ? (left / total).clamp(0.0, 1.0) : null, strokeWidth: 3.5, color: C.brand, backgroundColor: Colors.white12),
                Text('$left', style: font(size: 14, weight: FontWeight.w800, color: Colors.white)),
              ]),
            ),
        ]),
        const SizedBox(height: 12),
        Text('Tu gagnes', style: font(size: 12.5, color: Colors.white60)),
        Text(fcfa(asNum(p['estimatedEarnings'])), style: font(size: 30, weight: FontWeight.w800, color: Colors.white, spacing: -0.5)),
        const SizedBox(height: 14),
        _Step(icon: Ic.store, title: asStr(p['restaurantName']), hint: 'Récupération', first: true),
        _Step(icon: Ic.pin, title: [asStr(p['address']), asStr(p['landmark'])].where((x) => x.isNotEmpty).join(' · '), hint: 'Livraison'),
        if (asStr(p['readyAtLabel']).isNotEmpty) ...[
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.07), borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.white10)),
            child: Row(children: [
              const Icon(Ic.timer, size: 20, color: C.brand),
              const SizedBox(width: 10),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Plat prêt vers ${asStr(p['readyAtLabel'])} · trajet ${asNum(p['travelMinutes']).toInt()} min', style: font(size: 13.5, weight: FontWeight.w800, color: Colors.white)),
                const SizedBox(height: 2),
                Text(
                  asNum(p['departInMinutes']) > 0
                      ? 'Pars vers ${asStr(p['departAtLabel'])} (dans ${asNum(p['departInMinutes']).toInt()} min) pour arriver pile à l\'heure'
                      : 'Pars tout de suite pour arriver à temps',
                  style: font(size: 12.5, weight: FontWeight.w600, color: const Color(0xFFFFB27A)),
                ),
              ])),
            ]),
          ),
        ],
        const SizedBox(height: 16),
        Row(children: [
          Expanded(
            child: OutlinedButton(
              onPressed: _busy ? null : () => _act('/drivers/orders/${p['orderId']}/decline', 'Course refusée'),
              style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white24), minimumSize: const Size.fromHeight(54), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.md))),
              child: Text('Refuser', style: font(weight: FontWeight.w700, color: Colors.white)),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(flex: 2, child: PrimaryButton(label: 'Accepter la course', icon: Ic.check, loading: _busy, onPressed: () => _act('/drivers/orders/${p['orderId']}/accept', 'Course acceptée'))),
        ]),
      ]),
    );
  }

  LatLng? _pt(dynamic m) {
    if (m is! Map) return null;
    final a = asDouble(m['lat']);
    final b = asDouble(m['lng']);
    return a == null || b == null ? null : LatLng(a, b);
  }

  Widget _activeCard(Map<String, dynamic> o) {
    final t = ((o['tracking'] as Map?) ?? const {}).cast<String, dynamic>();
    final resto = _pt(t['restaurant']);
    final dest = _pt(t['delivery']);
    final status = asStr(o['status']);
    final picked = status == 'on_the_way';
    final customer = (o['customer'] as Map?) ?? const {};
    final items = ((o['items'] as List?) ?? []).whereType<Map>().toList();
    final cash = asStr(o['paymentMethod']) == 'cash';
    final pts = [resto, dest, _me].whereType<LatLng>().toList();
    final target = picked ? dest : resto;
    final label = switch (status) {
      'pending' => 'En attente du restaurant',
      'confirmed' || 'preparing' => 'Le restaurant prépare la commande',
      'ready' => 'Commande prête : va la récupérer',
      'on_the_way' => 'En route vers le client',
      _ => status,
    };
    final step = picked ? 2 : status == 'ready' ? 1 : 0;
    return Container(
      decoration: cardBox(radius: 24),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (pts.isNotEmpty)
          SizedBox(
            height: 210,
            child: FlutterMap(
              options: MapOptions(
                initialCameraFit: pts.length > 1 ? CameraFit.bounds(bounds: LatLngBounds.fromPoints(pts), padding: const EdgeInsets.all(40)) : null,
                initialCenter: pts.first,
                initialZoom: 15,
                interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
              ),
              children: [
                osmTiles(),
                MarkerLayer(markers: [
                  if (resto != null) Marker(point: resto, width: 38, height: 38, child: const MapPin(icon: Ic.store, color: C.ink)),
                  if (dest != null) Marker(point: dest, width: 38, height: 38, child: const MapPin(icon: Ic.home, color: C.brand)),
                  if (_me != null) Marker(point: _me!, width: 40, height: 40, child: const MapPin(icon: Ic.bike, color: C.success)),
                ]),
              ],
            ),
          ),
        Padding(
          padding: const EdgeInsets.all(18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              for (var i = 0; i < 3; i++) ...[
                Expanded(child: Container(height: 5, decoration: BoxDecoration(color: i <= step ? C.brand : C.surface2, borderRadius: BorderRadius.circular(9)))),
                if (i < 2) const SizedBox(width: 5),
              ],
            ]),
            const SizedBox(height: 6),
            Row(children: [
              Expanded(child: Text('En cuisine', style: small(step >= 0 ? C.brandDark : C.muted))),
              Expanded(child: Text('À récupérer', textAlign: TextAlign.center, style: small(step >= 1 ? C.brandDark : C.muted))),
              Expanded(child: Text('Chez le client', textAlign: TextAlign.end, style: small(step >= 2 ? C.brandDark : C.muted))),
            ]),
            const SizedBox(height: 12),
            Text(label, style: h2()),
            const SizedBox(height: 12),
            _Line(icon: Ic.store, text: asStr(o['restaurantName'])),
            _Line(icon: Ic.user, text: asStr(customer['name'], 'Client')),
            _Line(icon: Ic.pin, text: [asStr(o['address']), asStr(o['landmark'])].where((x) => x.isNotEmpty).join(' · ')),
            _Line(icon: Ic.bag, text: items.map((i) => '${i['qty']} × ${i['name']}').join(', ')),
            const SizedBox(height: 8),
            if (cash)
              Notice('Paiement en espèces : encaisse ${fcfa(asNum(o['total']))} à la livraison.', error: false)
            else
              Text('Déjà payé en ligne. Rien à encaisser.', style: small(C.success)),
            const SizedBox(height: 14),
            Row(children: [
              if (target != null)
                Expanded(child: GhostButton(label: picked ? 'Vers le client' : 'Vers le resto', icon: Ic.navigation, onPressed: () => openDirections(target.latitude, target.longitude))),
              if (target != null && asStr(customer['phone']).isNotEmpty) const SizedBox(width: 10),
              if (asStr(customer['phone']).isNotEmpty)
                Expanded(child: GhostButton(label: 'Appeler', icon: Ic.phone, onPressed: () => callPhone(asStr(customer['phone'])))),
            ]),
            const SizedBox(height: 10),
            if (status == 'pending' || status == 'confirmed')
              const PrimaryButton(label: 'En attente du restaurant', onPressed: null)
            else if (!picked)
              PrimaryButton(label: "J'ai récupéré la commande", icon: Ic.check, loading: _busy, onPressed: () => _act('/drivers/orders/${o['id']}/pickup', 'Bonne route !'))
            else
              PrimaryButton(label: 'Commande livrée', icon: Ic.check, dark: false, loading: _busy, onPressed: () => _confirmDelivered(o)),
          ]),
        ),
      ]),
    );
  }

  Future<void> _confirmDelivered(Map<String, dynamic> o) async {
    final cash = asStr(o['paymentMethod']) == 'cash';
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Commande remise au client ?', style: h3()),
        content: Text(cash ? 'Confirme que tu as encaissé ${fcfa(asNum(o['total']))}.' : 'Le client a bien reçu sa commande.', style: body()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Pas encore')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: Text('Oui, livrée', style: font(weight: FontWeight.w800, color: C.brandDark))),
        ],
      ),
    );
    if (ok == true) await _act('/drivers/orders/${o['id']}/complete', 'Livraison terminée, bravo !');
  }
}

/// Gros interrupteur en ligne / hors ligne, dans l'en-tête
class _OnlineSwitch extends StatelessWidget {
  final bool online, busy, disabled;
  final String status;
  final VoidCallback onTap;
  const _OnlineSwitch({required this.online, required this.busy, required this.status, required this.onTap, this.disabled = false});
  @override
  Widget build(BuildContext context) {
    final locked = disabled || status == 'busy';
    return Material(
      color: online ? Colors.white : C.brand,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: (busy || locked) ? null : onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          child: Row(children: [
            Container(
              width: 40, height: 40,
              decoration: BoxDecoration(color: online ? C.successSoft : Colors.white.withValues(alpha: 0.2), shape: BoxShape.circle),
              child: busy
                  ? Padding(padding: const EdgeInsets.all(11), child: CircularProgressIndicator(strokeWidth: 2.2, color: online ? C.success : Colors.white))
                  : Icon(Ic.power, size: 20, color: online ? C.success : Colors.white),
            ),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                online ? (status == 'busy' ? 'En course' : 'Tu es en ligne') : 'Passer en ligne',
                style: font(size: 16, weight: FontWeight.w800, color: online ? C.ink : Colors.white),
              ),
              Text(
                online ? (status == 'busy' ? 'Termine la course pour te mettre hors ligne' : 'Touche pour passer hors ligne') : 'Ta position sera partagée pour recevoir des courses',
                style: font(size: 12, weight: FontWeight.w500, color: online ? C.muted : Colors.white.withValues(alpha: 0.85)),
              ),
            ])),
            if (online)
              Container(width: 10, height: 10, decoration: BoxDecoration(color: C.success, shape: BoxShape.circle, boxShadow: [BoxShadow(color: C.success.withValues(alpha: 0.5), blurRadius: 8, spreadRadius: 2)])),
          ]),
        ),
      ),
    );
  }
}

/// Étape d'un trajet (récupération puis livraison) dans la carte de course
class _Step extends StatelessWidget {
  final IconData icon;
  final String title, hint;
  final bool first;
  const _Step({required this.icon, required this.title, required this.hint, this.first = false});
  @override
  Widget build(BuildContext context) => title.isEmpty
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 32, height: 32,
              decoration: BoxDecoration(color: first ? Colors.white.withValues(alpha: 0.12) : C.brand.withValues(alpha: 0.25), borderRadius: BorderRadius.circular(10)),
              child: Icon(icon, size: 16, color: first ? Colors.white : const Color(0xFFFFB27A)),
            ),
            const SizedBox(width: 10),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(hint, style: font(size: 11.5, weight: FontWeight.w600, color: Colors.white54)),
              Text(title, style: font(size: 14, weight: FontWeight.w700, color: Colors.white, height: 1.35)),
            ])),
          ]),
        );
}

class _Line extends StatelessWidget {
  final IconData icon;
  final String text;
  final bool light;
  const _Line({required this.icon, required this.text, this.light = false});
  @override
  Widget build(BuildContext context) => text.isEmpty
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, size: 16, color: light ? Colors.white60 : C.muted),
            const SizedBox(width: 10),
            Expanded(child: Text(text, style: font(size: 14, weight: FontWeight.w600, color: light ? Colors.white : C.ink2, height: 1.4))),
          ]),
        );
}
