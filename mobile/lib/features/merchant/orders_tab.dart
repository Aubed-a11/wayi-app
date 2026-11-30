import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/actions.dart';
import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/icons.dart';
import '../../core/theme.dart';
import '../../core/ui.dart';
import '../../models/models.dart';
import '../espaces/pro_ui.dart';
import 'track_driver_screen.dart';

/// Commandes du restaurant : accepter, preparer, plat pret, suivre le livreur
class OrdersTab extends StatefulWidget {
  const OrdersTab({super.key});
  @override
  State<OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends State<OrdersTab> with WidgetsBindingObserver {
  List<Map<String, dynamic>> _orders = [];
  bool _loading = true;
  String? _error;
  Timer? _poll;
  final Set<String> _known = {};
  String? _working;
  Map<String, dynamic>? _dash;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
    _poll = Timer.periodic(const Duration(seconds: 8), (_) => _load());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _load();
  }

  Future<void> _load() async {
    try {
      final r = await Future.wait([Api.instance.get('/merchants/orders'), Api.instance.get('/merchants/dashboard')]);
      final d = r[0];
      _dash = r[1];
      final list = (d['orders'] as List? ?? []).map((e) => (e as Map).cast<String, dynamic>()).toList()
        ..sort((a, b) => asStr(b['createdAt']).compareTo(asStr(a['createdAt'])));
      final fresh = list.where((o) => o['status'] == 'pending' && !_known.contains(o['id'])).toList();
      if (fresh.isNotEmpty && _known.isNotEmpty) {
        HapticFeedback.heavyImpact();
        SystemSound.play(SystemSoundType.alert);
      }
      _known.addAll(list.map((o) => o['id'].toString()));
      if (mounted) setState(() { _orders = list; _error = null; _loading = false; });
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _loading = false; });
    }
  }

  Future<void> _run(String id, Future<void> Function() action, String ok) async {
    setState(() => _working = id);
    try {
      await action();
      if (mounted) toast(context, ok);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _working = null);
      _load();
    }
  }

  Future<void> _status(Map o, String status, String ok) =>
      _run(o['id'].toString(), () => Api.instance.put('/merchants/orders/${o['id']}/status', {'status': status}), ok);

  Future<void> _reject(Map o) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Refuser cette commande ?', style: h3()),
        content: Text('Le client sera prévenu que tu ne peux pas la préparer.', style: body()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Retour')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: Text('Refuser', style: font(weight: FontWeight.w700, color: C.danger))),
        ],
      ),
    );
    if (yes == true) await _status(o, 'cancelled', 'Commande refusée');
  }

  Future<void> _chooseDriver(Map o) async {
    List<Map> drivers = [];
    try {
      final d = await Api.instance.get('/merchants/orders/${o['id']}/available-drivers');
      drivers = (d['drivers'] as List? ?? []).whereType<Map>().toList();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
      return;
    }
    if (!mounted) return;
    final chosen = await showModalBottomSheet<Map>(
      context: context,
      builder: (c) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Livreurs disponibles', style: h2()),
            const SizedBox(height: 6),
            Text("WAYI propose aussi la course automatiquement au plus proche.", style: small()),
            const SizedBox(height: 12),
            if (drivers.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 20), child: Text('Aucun livreur en ligne pour le moment.', style: body(C.muted))),
            for (final d in drivers)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Ic.bike, color: C.success),
                title: Text(asStr(d['name']), style: font(size: 15, weight: FontWeight.w700)),
                subtitle: Text([if (d['distanceKm'] != null) '${d['distanceKm']} km', if (d['rating'] != null) 'note ${d['rating']}'].join(' · '), style: small()),
                
                onTap: () => Navigator.pop(c, d),
              ),
          ]),
        ),
      ),
    );
    if (chosen != null) {
      await _run(o['id'].toString(), () => Api.instance.put('/merchants/orders/${o['id']}/assign-driver', {'driverId': chosen['id']}), '${chosen['name']} va récupérer la commande');
    }
  }

  String _filter = '';

  @override
  Widget build(BuildContext context) {
    final todo = _orders.where((o) => o['status'] == 'pending').toList();
    final cooking = _orders.where((o) => o['status'] == 'preparing' || o['status'] == 'confirmed').toList();
    final out = _orders.where((o) => o['status'] == 'ready' || o['status'] == 'on_the_way').toList();
    final done = _orders.where((o) => !activeStatuses.contains(o['status'])).take(20).toList();
    final f = _filter.isNotEmpty ? _filter : todo.isNotEmpty ? 'todo' : cooking.isNotEmpty ? 'cooking' : out.isNotEmpty ? 'out' : 'todo';
    final shown = switch (f) { 'cooking' => cooking, 'out' => out, 'done' => done, _ => todo };
    final todayRevenue = asNum(((_dash?['stats'] as Map?) ?? const {})['todayRevenue']);
    final m = ((_dash?['merchant'] as Map?) ?? const {});
    final name = asStr(m['restaurantName'], 'Mon restaurant');
    return Container(
      color: const Color(0xFFF6F7F9),
      child: RefreshIndicator(
        color: C.brand,
        onRefresh: _load,
        child: ListView(padding: EdgeInsets.zero, children: [
          ProHero(
            leading: RestoLogo(url: m['restaurantLogo'] as String?, name: name, size: 52),
            overline: _greeting(),
            title: name,
            subtitle: todo.isEmpty ? 'Aucune commande en attente. Les nouvelles arrivent avec une alerte.' : '${todo.length} commande${todo.length > 1 ? 's' : ''} à accepter maintenant',
            trailing: HeroIconButton(icon: Ic.refresh, tooltip: 'Actualiser', onTap: _load),
            bottom: Row(children: [
              HeroStat(value: '${todo.length}', label: 'À accepter', icon: Ic.bell, highlight: todo.isNotEmpty),
              const SizedBox(width: 8),
              HeroStat(value: '${cooking.length}', label: 'En cuisine', icon: Ic.flame),
              const SizedBox(width: 8),
              HeroStat(value: fcfa(todayRevenue), label: "Aujourd'hui", icon: Ic.coins),
            ]),
          ),
          SizedBox(
            height: 64,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 16, 8, 8), children: [
              FilterPill(label: 'À accepter', count: todo.length, on: f == 'todo', dot: C.brand, onTap: () => setState(() => _filter = 'todo')),
              FilterPill(label: 'En cuisine', count: cooking.length, on: f == 'cooking', dot: const Color(0xFFE8A317), onTap: () => setState(() => _filter = 'cooking')),
              FilterPill(label: 'En route', count: out.length, on: f == 'out', dot: C.success, onTap: () => setState(() => _filter = 'out')),
              FilterPill(label: 'Terminées', on: f == 'done', dot: C.muted, onTap: () => setState(() => _filter = 'done')),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 30),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (_loading) const Padding(padding: EdgeInsets.only(top: 60), child: Center(child: CircularProgressIndicator(color: C.brand))),
              if (_error != null) Notice(_error!),
              if (!_loading && shown.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 30),
                  child: EmptyState(
                    icon: f == 'done' ? Ic.check : f == 'out' ? Ic.bike : f == 'cooking' ? Ic.flame : Ic.receipt,
                    title: switch (f) { 'cooking' => 'Rien en cuisine', 'out' => 'Aucune commande en route', 'done' => 'Pas encore de commande terminée', _ => 'Pas de commande à accepter' },
                    text: f == 'todo' ? 'Les nouvelles commandes apparaissent ici, avec une alerte sonore.' : 'Elles apparaîtront ici au fil de la journée.',
                  ),
                ),
              for (final o in shown) _card(o, compact: f == 'done'),
            ]),
          ),
        ]),
      ),
    );
  }

  String _greeting() {
    final h = DateTime.now().hour;
    return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  }

  static const _tones = {
    'pending': C.brand, 'confirmed': Color(0xFFE8A317), 'preparing': Color(0xFFE8A317),
    'ready': C.success, 'on_the_way': C.success, 'delivered': Color(0xFF6B7280), 'cancelled': C.danger,
  };

  Widget _card(Map<String, dynamic> o, {bool compact = false}) {
    final status = asStr(o['status']);
    final items = ((o['items'] as List?) ?? []).whereType<Map>().toList();
    final driver = (o['driver'] as Map?);
    final pay = asStr(o['paymentStatus']);
    final payToMe = asStr(o['paymentProvider']) == 'manual' && asStr(o['paymentPayee']) == 'restaurant' && (pay == 'awaiting_payment' || pay == 'claimed');
    final waitingWayi = asStr(o['paymentProvider']) == 'manual' && asStr(o['paymentPayee']) != 'restaurant' && (pay == 'awaiting_payment' || pay == 'claimed');
    final working = _working == o['id'];
    final tone = _tones[status] ?? C.muted;
    final customer = asStr(o['customerName'], 'Client');
    final initials = customer.trim().isEmpty ? 'C' : customer.trim().split(RegExp(r'\s+')).take(2).map((p) => p[0].toUpperCase()).join();
    final shortId = asStr(o['id']).length > 6 ? asStr(o['id']).substring(asStr(o['id']).length - 6).toUpperCase() : asStr(o['id']).toUpperCase();
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: status == 'pending' ? C.brand.withValues(alpha: 0.55) : const Color(0xFFEEF0F3), width: status == 'pending' ? 1.6 : 1),
        boxShadow: [BoxShadow(color: (status == 'pending' ? C.brand : const Color(0xFF15181F)).withValues(alpha: status == 'pending' ? 0.16 : 0.06), blurRadius: 18, offset: const Offset(0, 6))],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
          child: Row(children: [
            Container(
              width: 44, height: 44, alignment: Alignment.center,
              decoration: BoxDecoration(color: tone.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(14)),
              child: Text(initials, style: font(size: 15, weight: FontWeight.w800, color: tone)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(customer, style: font(size: 15.5, weight: FontWeight.w800), maxLines: 1, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 2),
                Row(children: [
                  const Icon(Ic.clock, size: 12.5, color: C.muted),
                  const SizedBox(width: 4),
                  Text('${hourOf(asStr(o['createdAt']))} · n° $shortId', style: small()),
                ]),
              ]),
            ),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(fcfa(asNum(o['subtotal'])), style: font(size: 16, weight: FontWeight.w800, color: C.ink)),
              const SizedBox(height: 4),
              StatusDot(status == 'pending' ? 'Nouvelle' : (orderStatusLabels[status] ?? status), color: tone),
            ]),
          ]),
        ),
        if (!compact) ...[
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 16),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: const Color(0xFFF7F8FA), borderRadius: BorderRadius.circular(16)),
            child: Column(children: [
              for (var k = 0; k < items.length; k++)
                Padding(
                  padding: EdgeInsets.only(bottom: k == items.length - 1 ? 0 : 8),
                  child: Row(children: [
                    Container(
                      width: 30, height: 26, alignment: Alignment.center,
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFE6E8EC))),
                      child: Text('${items[k]['qty']}×', style: font(size: 12.5, weight: FontWeight.w800, color: C.brandDark)),
                    ),
                    const SizedBox(width: 10),
                    Expanded(child: Text(asStr(items[k]['name']), style: font(size: 14, weight: FontWeight.w600, color: C.ink2), maxLines: 2, overflow: TextOverflow.ellipsis)),
                  ]),
                ),
              if (asStr(o['landmark']).isNotEmpty) ...[
                const SizedBox(height: 10),
                Row(children: [
                  const Icon(Ic.pin, size: 14, color: C.muted),
                  const SizedBox(width: 6),
                  Expanded(child: Text(asStr(o['landmark']), style: small(C.ink2), maxLines: 2, overflow: TextOverflow.ellipsis)),
                ]),
              ],
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (status == 'pending' && payToMe) ...[
                Notice(pay == 'claimed'
                    ? 'Le client dit avoir envoyé ${fcfa(asNum(o['total']))} sur ton numéro. Vérifie puis confirme.'
                    : 'Paiement Mobile Money attendu sur ton numéro (${fcfa(asNum(o['total']))}).', error: false),
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: GhostButton(label: 'Pas reçu', onPressed: working ? null : () => _run(o['id'].toString(), () => Api.instance.put('/merchants/orders/${o['id']}/payment', {'action': 'reject'}), 'Paiement signalé comme non reçu'))),
                  const SizedBox(width: 10),
                  Expanded(flex: 2, child: PrimaryButton(label: "J'ai reçu l'argent", loading: working, onPressed: () => _run(o['id'].toString(), () => Api.instance.put('/merchants/orders/${o['id']}/payment', {'action': 'confirm'}), 'Paiement confirmé'))),
                ]),
              ] else if (status == 'pending' && waitingWayi) ...[
                const Notice('Paiement en cours de vérification par WAYI. Tu pourras accepter juste après.', error: false),
              ] else if (status == 'pending') ...[
                Row(children: [
                  Expanded(child: GhostButton(label: 'Refuser', onPressed: working ? null : () => _reject(o))),
                  const SizedBox(width: 10),
                  Expanded(flex: 2, child: PrimaryButton(label: 'Accepter', icon: Ic.check, loading: working, onPressed: () => _status(o, 'preparing', 'Commande acceptée, au fourneau !'))),
                ]),
              ],
              if (status == 'preparing' || status == 'confirmed') ...[
                _driverRow(driver, searching: driver == null),
                const SizedBox(height: 10),
                Row(children: [
                  if (driver == null) ...[Expanded(child: GhostButton(label: 'Livreur', icon: Ic.bike, onPressed: working ? null : () => _chooseDriver(o))), const SizedBox(width: 10)],
                  Expanded(flex: 2, child: PrimaryButton(label: 'Plat prêt', icon: Ic.check, loading: working, onPressed: () => _status(o, 'ready', 'Le livreur est prévenu'))),
                ]),
              ],
              if (status == 'ready' || status == 'on_the_way') ...[
                _driverRow(driver, searching: driver == null, phone: true),
                const SizedBox(height: 10),
                if (driver == null)
                  GhostButton(label: 'Choisir un livreur', icon: Ic.bike, onPressed: working ? null : () => _chooseDriver(o))
                else
                  GhostButton(label: 'Suivre le livreur', icon: Ic.navigation, onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TrackDriverScreen(orderId: o['id'].toString())))),
              ],
            ]),
          ),
        ] else
          const SizedBox(height: 4),
      ]),
    );
  }

  Widget _driverRow(Map? driver, {bool searching = false, bool phone = false}) => Container(
        padding: const EdgeInsets.fromLTRB(12, 10, 6, 10),
        decoration: BoxDecoration(
          color: searching ? C.brandSoft : C.successSoft,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(children: [
          Container(
            width: 34, height: 34,
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
            child: searching
                ? const Padding(padding: EdgeInsets.all(9), child: CircularProgressIndicator(strokeWidth: 2, color: C.brand))
                : const Icon(Ic.bike, size: 18, color: C.success),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(searching ? 'Recherche du livreur' : asStr(driver?['name']), style: font(size: 13.5, weight: FontWeight.w800, color: searching ? C.brandDark : const Color(0xFF17663E))),
              Text(searching ? 'WAYI choisit le livreur le plus proche' : 'Livreur de la commande', style: small()),
            ]),
          ),
          if (!searching && phone && asStr(driver?['phone']).isNotEmpty)
            IconButton(icon: const Icon(Ic.phone, size: 19, color: Color(0xFF17663E)), onPressed: () => callPhone(asStr(driver?['phone']))),
        ]),
      );
}
