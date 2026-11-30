import 'package:flutter/material.dart';
import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/icons.dart';
import '../../core/theme.dart';
import '../../core/ui.dart';
import '../../models/models.dart';
import '../espaces/pro_ui.dart';
import 'dish_form_screen.dart';

const periodLabels = {'petit_dejeuner': 'Petit-déjeuner', 'dejeuner': 'Déjeuner', 'gouter': 'Goûter', 'diner': 'Dîner'};
const categoryLabels = {'plats_locaux': 'Plats locaux', 'healthy': 'Healthy', 'burgers': 'Fast-food', 'grillades': 'Grillades', 'boissons': 'Boissons'};

/// Le menu du restaurant : ajouter, modifier, retirer des plats
class MenuTab extends StatefulWidget {
  const MenuTab({super.key});
  @override
  State<MenuTab> createState() => _MenuTabState();
}

class _MenuTabState extends State<MenuTab> {
  List<Map<String, dynamic>> _dishes = [];
  int? _max;
  int? _weekly;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await Api.instance.get('/merchants/dishes');
      _dishes = (d['dishes'] as List? ?? []).map((e) => (e as Map).cast<String, dynamic>()).toList();
      _max = d['maxDishes'] is num ? (d['maxDishes'] as num).toInt() : null;
      _weekly = d['weeklyDishes'] is num ? (d['weeklyDishes'] as num).toInt() : null;
      _error = null;
    } on ApiException catch (e) {
      _error = e.message;
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _open([Map<String, dynamic>? dish]) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => DishFormScreen(dish: dish)));
    if (changed == true) _load();
  }

  Future<void> _delete(Map d) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Retirer « ${d['name']} » ?', style: h3()),
        content: Text('Le plat ne sera plus proposé aux clients.', style: body()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Garder')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: Text('Retirer', style: font(weight: FontWeight.w700, color: C.danger))),
        ],
      ),
    );
    if (yes != true) return;
    try {
      await Api.instance.delete('/merchants/dishes/${d['id']}');
      _load();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final full = _max != null && _dishes.length >= _max!;
    final online = _weekly != null ? _dishes.where((d) => d['onlineThisWeek'] == true).length : _dishes.length;
    return Scaffold(
      backgroundColor: const Color(0xFFF6F7F9),
      floatingActionButton: full
          ? null
          : Container(
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), gradient: buttonGradient, boxShadow: [BoxShadow(color: C.brandDark.withValues(alpha: 0.35), blurRadius: 18, offset: const Offset(0, 8))]),
              child: FloatingActionButton.extended(
                onPressed: () => _open(),
                backgroundColor: Colors.transparent,
                elevation: 0, highlightElevation: 0,
                icon: const Icon(Ic.plus, color: Colors.white),
                label: Text('Ajouter un plat', style: font(weight: FontWeight.w800, color: Colors.white)),
              ),
            ),
      body: RefreshIndicator(
        color: C.brand,
        onRefresh: _load,
        child: ListView(padding: EdgeInsets.zero, children: [
          ProHero(
            overline: 'Ma carte',
            title: 'Mon menu',
            subtitle: _max != null ? 'Jusqu\'à $_max plats avec ton abonnement' : 'Tes plats, tels que les clients les voient',
            trailing: HeroIconButton(icon: Ic.plus, tooltip: 'Ajouter un plat', onTap: full ? null : () => _open()),
            bottom: Row(children: [
              HeroStat(value: '${_dishes.length}${_max != null ? '/$_max' : ''}', label: 'Plats', icon: Ic.utensils),
              const SizedBox(width: 8),
              HeroStat(value: '$online', label: _weekly != null ? 'Cette semaine' : 'En ligne', icon: Ic.eye, highlight: true),
              const SizedBox(width: 8),
              HeroStat(value: _dishes.isEmpty ? '-' : fcfa(_dishes.map((d) => asNum(d['price'])).reduce((a, b) => a + b) / _dishes.length), label: 'Prix moyen', icon: Ic.coins),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 110),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (_weekly != null) ...[
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: const Color(0xFFEEF0F3))),
                  child: Row(children: [
                    Container(width: 38, height: 38, decoration: BoxDecoration(color: C.brandSoft, borderRadius: BorderRadius.circular(12)), child: const Icon(Ic.refresh, size: 18, color: C.brand)),
                    const SizedBox(width: 12),
                    Expanded(child: Text('Les clients voient $_weekly plats par semaine. Chaque lundi à minuit, la carte passe aux $_weekly suivants.', style: small(C.ink2))),
                  ]),
                ),
                const SizedBox(height: 12),
              ],
              if (full) ...[const Notice("Tu as atteint la limite de plats de ton abonnement.", error: false), const SizedBox(height: 12)],
              if (_loading) const Padding(padding: EdgeInsets.only(top: 60), child: Center(child: CircularProgressIndicator(color: C.brand))),
              if (_error != null) Notice(_error!),
              if (!_loading && _dishes.isEmpty)
                const Padding(padding: EdgeInsets.only(top: 30), child: EmptyState(icon: Ic.utensils, title: 'Ton menu est vide', text: 'Ajoute tes plats avec une belle photo : ils apparaîtront dans le menu du jour de WAYI.')),
              if (_dishes.isNotEmpty)
                LayoutBuilder(builder: (context, c) {
                  final w = (c.maxWidth - 12) / 2;
                  return Wrap(spacing: 12, runSpacing: 12, children: [for (final d in _dishes) SizedBox(width: w, child: _dishCard(d))]);
                }),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _dishCard(Map<String, dynamic> d) {
    final thisWeek = d['onlineThisWeek'] == true;
    final nextWeek = d['onlineNextWeek'] == true;
    final badge = _weekly == null ? null : thisWeek ? ('En ligne', C.success) : nextWeek ? ('Semaine prochaine', const Color(0xFFE8A317)) : ('Plus tard', C.muted);
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      elevation: 0,
      child: InkWell(
        onTap: () => _open(d),
        child: Container(
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), border: Border.all(color: const Color(0xFFEEF0F3))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Stack(children: [
              Photo(d['image'] as String?, height: 120, width: double.infinity, radius: 0),
              if (badge != null)
                Positioned(left: 8, top: 8, child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(999)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Container(width: 6, height: 6, decoration: BoxDecoration(color: badge.$2, shape: BoxShape.circle)),
                    const SizedBox(width: 5),
                    Text(badge.$1, style: font(size: 10.5, weight: FontWeight.w800, color: C.ink)),
                  ]),
                )),
              Positioned(right: 6, top: 6, child: Material(
                color: Colors.white, shape: const CircleBorder(),
                child: InkWell(customBorder: const CircleBorder(), onTap: () => _delete(d), child: const SizedBox(width: 32, height: 32, child: Icon(Ic.trash, size: 15, color: C.danger))),
              )),
            ]),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(asStr(d['name']), style: font(size: 14, weight: FontWeight.w800, height: 1.25), maxLines: 2, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 3),
                Text(periodLabels[d['period']] ?? '', style: small(), maxLines: 1),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(child: Text(fcfa(asNum(d['price'])), style: font(size: 14.5, weight: FontWeight.w800, color: C.brandDark))),
                  const Icon(Ic.pencil, size: 15, color: C.muted),
                ]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

/// Utilise pour les sections d'apercu
Dish dishFromMap(Map<String, dynamic> m) => Dish.fromJson(m);
