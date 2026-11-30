import 'package:flutter/material.dart';
import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/icons.dart';
import '../../core/ui.dart';
import '../espaces/pro_ui.dart';

/// Chiffres du restaurant : ventes, net apres commission, plats qui marchent
class StatsTab extends StatefulWidget {
  const StatsTab({super.key});
  @override
  State<StatsTab> createState() => _StatsTabState();
}

class _StatsTabState extends State<StatsTab> {
  Map<String, dynamic>? _dash;
  Map<String, dynamic>? _an;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await Future.wait([Api.instance.get('/merchants/dashboard'), Api.instance.get('/merchants/analytics')]);
      if (mounted) setState(() { _dash = r[0]; _an = r[1]; _error = null; });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = ((_dash?['stats'] as Map?) ?? const {});
    final rev = ((_an?['revenue'] as Map?) ?? const {});
    final top = ((_an?['dishEarnings'] as List?) ?? []).whereType<Map>().toList();
    final best = top.isEmpty ? 0 : top.map((d) => asNum(d['revenue'])).reduce((a, b) => a > b ? a : b);
    final maxRev = best > 0 ? best : 1;
    final sub = (((_dash?['merchant'] as Map?) ?? const {})['subscriptionInfo'] as Map?) ?? const {};
    return Container(
      color: const Color(0xFFF6F7F9),
      child: RefreshIndicator(
        color: C.brand,
        onRefresh: _load,
        child: ListView(padding: EdgeInsets.zero, children: [
          ProHero(
            overline: "Chiffre d'affaires du jour",
            title: _dash == null ? '...' : fcfa(asNum(s['todayRevenue'])),
            subtitle: _dash == null ? null : '${asNum(s['todayOrders']).toInt()} commande${asNum(s['todayOrders']) > 1 ? 's' : ''} aujourd\'hui',
            trailing: HeroIconButton(icon: Ic.refresh, tooltip: 'Actualiser', onTap: _load),
            bottom: Row(children: [
              HeroStat(value: fcfa(asNum(s['monthlyRevenue'])), label: 'Ce mois', icon: Ic.chart),
              const SizedBox(width: 8),
              HeroStat(value: asNum(s['reviewCount']) == 0 || s['rating'] == null ? 'Nouveau' : '${asNum(s['rating']).toStringAsFixed(1)}/5', label: asNum(s['reviewCount']) == 0 ? 'Pas encore d\'avis' : '${asNum(s['reviewCount']).toInt()} avis', icon: Ic.star, highlight: true),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 30),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (_error != null) Notice(_error!),
              if (_dash == null && _error == null) const Padding(padding: EdgeInsets.only(top: 60), child: Center(child: CircularProgressIndicator(color: C.brand))),
              if (_dash != null) ...[
                Row(children: [
                  ProStat(icon: Ic.wallet, tone: C.success, value: fcfa(asNum(rev['net'])), label: 'Net encaissé (après ${asStr(rev['commissionRate'], '15%')})'),
                  const SizedBox(width: 10),
                  ProStat(icon: Ic.bag, tone: const Color(0xFF3B82F6), value: fcfa(asNum((_an?['orders'] as Map?)?['avgBasket'])), label: 'Panier moyen'),
                ]),
                const SizedBox(height: 10),
                Row(children: [
                  ProStat(icon: Ic.receipt, tone: C.brand, value: '${asNum(s['totalOrders']).toInt()}', label: 'Commandes au total'),
                  const SizedBox(width: 10),
                  ProStat(icon: Ic.coins, tone: const Color(0xFF8B5CF6), value: fcfa(asNum(s['totalRevenue'])), label: 'Ventes au total'),
                ]),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(20),
                    gradient: const LinearGradient(colors: [Color(0xFF2A2F3A), Color(0xFF15181F)]),
                  ),
                  child: Row(children: [
                    Container(width: 44, height: 44, decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(14)), child: const Icon(Ic.trophy, color: Color(0xFFFFC35A), size: 21)),
                    const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(sub['label'] != null ? 'Abonnement ${sub['label']}' : 'Offre gratuite', style: font(size: 15, weight: FontWeight.w800, color: Colors.white)),
                      const SizedBox(height: 2),
                      Text(asStr(_dash?['message']), style: font(size: 12.5, color: Colors.white70, height: 1.4)),
                    ])),
                  ]),
                ),
                ProSection('Ce qui se vend', count: top.isEmpty ? null : '${top.length}'),
                if (top.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: cardBox(radius: 20),
                    child: Row(children: [
                      const Icon(Ic.chart, color: C.muted),
                      const SizedBox(width: 12),
                      Expanded(child: Text('Le classement de tes plats apparaîtra après tes premières livraisons.', style: small(C.ink2))),
                    ]),
                  )
                else
                  Container(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                    decoration: cardBox(radius: 20),
                    child: Column(children: [
                      for (var i = 0; i < top.take(8).length; i++)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 14),
                          child: Row(children: [
                            Container(
                              width: 30, height: 30, alignment: Alignment.center,
                              decoration: BoxDecoration(color: i == 0 ? C.brand : C.surface, borderRadius: BorderRadius.circular(10)),
                              child: Text('${i + 1}', style: font(size: 13, weight: FontWeight.w800, color: i == 0 ? Colors.white : C.ink2)),
                            ),
                            const SizedBox(width: 12),
                            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Row(children: [
                                Expanded(child: Text(asStr(top[i]['name']), style: font(size: 14, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
                                Text(fcfa(asNum(top[i]['net'])), style: font(size: 13, weight: FontWeight.w800, color: C.brandDark)),
                              ]),
                              const SizedBox(height: 6),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(6),
                                child: LinearProgressIndicator(value: (asNum(top[i]['revenue']) / maxRev).toDouble(), minHeight: 7, backgroundColor: C.surface, color: i == 0 ? C.brand : const Color(0xFFFFB27A)),
                              ),
                              const SizedBox(height: 3),
                              Text('${asNum(top[i]['qty']).toInt()} vendu${asNum(top[i]['qty']) > 1 ? 's' : ''}', style: small()),
                            ])),
                          ]),
                        ),
                    ]),
                  ),
              ],
            ]),
          ),
        ]),
      ),
    );
  }
}
