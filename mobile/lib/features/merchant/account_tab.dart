import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/icons.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/ui.dart';
import '../espaces/account_sheet.dart';
import '../espaces/delete_account.dart';
import '../espaces/pro_ui.dart';

/// Compte du restaurant : numeros d'encaissement Mobile Money, mot de passe, deconnexion
class AccountTab extends StatefulWidget {
  const AccountTab({super.key});
  @override
  State<AccountTab> createState() => _AccountTabState();
}

class _AccountTabState extends State<AccountTab> {
  final _mtn = TextEditingController();
  final _moov = TextEditingController();
  Map<String, dynamic>? _dash;
  bool _saving = false;
  bool _logoBusy = false;

  Future<void> _changeLogo() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 600, maxHeight: 600, imageQuality: 85);
    if (file == null) return;
    setState(() => _logoBusy = true);
    try {
      final bytes = await file.readAsBytes();
      final n = file.name.toLowerCase();
      final ext = n.endsWith('.png') ? 'png' : n.endsWith('.webp') ? 'webp' : 'jpg';
      final r = await Api.instance.post('/merchants/logo', {'data': base64Encode(bytes), 'ext': ext});
      if (mounted) toast(context, asStr(r['message'], 'Logo enregistré'));
      await _load();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _logoBusy = false);
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await Future.wait([Api.instance.get('/merchants/payout'), Api.instance.get('/merchants/dashboard')]);
      _mtn.text = asStr(r[0]['momoMtn']);
      _moov.text = asStr(r[0]['momoMoov']);
      if (mounted) setState(() => _dash = r[1]);
    } catch (_) {}
  }

  Future<void> _savePayout() async {
    setState(() => _saving = true);
    try {
      final r = await Api.instance.put('/merchants/payout', {'momoMtn': _mtn.text.trim(), 'momoMoov': _moov.text.trim()});
      if (mounted) toast(context, asStr(r['message'], 'Enregistré'));
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final m = ((_dash?['merchant'] as Map?) ?? const {});
    final sub = ((m['subscriptionInfo'] as Map?) ?? const {});
    final name = asStr(m['restaurantName'], s.name);
    return Container(
      color: const Color(0xFFF6F7F9),
      child: ListView(padding: EdgeInsets.zero, children: [
        ProHero(
          leading: GestureDetector(
            onTap: _logoBusy ? null : _changeLogo,
            child: Stack(children: [
              Container(
                decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3)),
                child: RestoLogo(url: m['restaurantLogo'] as String?, name: name, size: 64),
              ),
              Positioned(
                right: 0, bottom: 0,
                child: Container(
                  width: 26, height: 26,
                  decoration: BoxDecoration(color: C.ink, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
                  child: _logoBusy
                      ? const Padding(padding: EdgeInsets.all(5), child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Ic.camera, size: 13, color: Colors.white),
                ),
              ),
            ]),
          ),
          overline: 'Espace restaurant',
          title: name,
          subtitle: '${s.name} · ${sub['label'] != null ? 'abonnement ${asStr(sub['label'])}' : 'offre gratuite'}',
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 30),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (m['restaurantLogo'] == null)
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: Material(
                  color: C.brandSoft,
                  borderRadius: BorderRadius.circular(18),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: _logoBusy ? null : _changeLogo,
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Row(children: [
                        const Icon(Ic.image, color: C.brand),
                        const SizedBox(width: 12),
                        Expanded(child: Text('Ajoute le logo de ton restaurant pour ton espace et tes reçus.', style: font(size: 13.5, weight: FontWeight.w600, color: C.brandDark))),
                      ]),
                    ),
                  ),
                ),
              ),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: cardBox(radius: 22),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  Container(width: 40, height: 40, decoration: BoxDecoration(color: C.successSoft, borderRadius: BorderRadius.circular(12)), child: const Icon(Ic.wallet, size: 19, color: C.success)),
                  const SizedBox(width: 12),
                  Expanded(child: Text('Où tes clients te paient', style: font(size: 16, weight: FontWeight.w800))),
                ]),
                const SizedBox(height: 8),
                Text("Les numéros Mobile Money qui reçoivent l'argent des commandes. Tu confirmes ensuite la réception dans Commandes. Sans numéro, c'est WAYI qui encaisse.", style: small()),
                const SizedBox(height: 14),
                Field(label: 'Numéro MTN MoMo', icon: Ic.phone, controller: _mtn, hint: 'Ex : 01 42 43 63 87', keyboard: TextInputType.phone),
                const SizedBox(height: 12),
                Field(label: 'Numéro Moov Money', icon: Ic.phone, controller: _moov, hint: 'Ex : 01 94 80 55 22', keyboard: TextInputType.phone),
                const SizedBox(height: 14),
                PrimaryButton(label: 'Enregistrer mes numéros', loading: _saving, onPressed: _savePayout),
              ]),
            ),
            const SizedBox(height: 14),
            Container(
              decoration: cardBox(radius: 22),
              clipBehavior: Clip.antiAlias,
              child: Column(children: [
                ProTile(icon: Ic.lock, label: 'Changer mon mot de passe', tone: const Color(0xFF3B82F6), onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ChangePasswordScreen(path: '/merchants/me/password')))),
                const Divider(height: 1, indent: 66),
                ProTile(icon: Ic.logout, label: 'Se déconnecter', danger: true, onTap: () => s.logout()),
                const Divider(height: 1, indent: 66),
                ProTile(icon: Ic.trash, label: 'Supprimer mon compte', hint: 'Définitif, après confirmation', danger: true, onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DeleteAccountScreen()))),
              ]),
            ),
            const SizedBox(height: 22),
            Center(child: Text('WAYI Pro', style: small())),
          ]),
        ),
      ]),
    );
  }
}
