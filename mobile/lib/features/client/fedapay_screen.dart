import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../../core/api.dart';
import '../../core/icons.dart';
import '../../core/theme.dart';
import '../../core/ui.dart';

/// Page de paiement securisee FedaPay (MTN MoMo, Moov Money, carte).
/// Quand FedaPay renvoie vers WAYI (?paiement=...), le serveur verifie le paiement.
/// Renvoie true si le paiement est confirme.
class FedapayScreen extends StatefulWidget {
  final String orderId;
  final String url;
  const FedapayScreen({super.key, required this.orderId, required this.url});
  @override
  State<FedapayScreen> createState() => _FedapayScreenState();
}

class _FedapayScreenState extends State<FedapayScreen> {
  late final WebViewController _web;
  bool _verifying = false;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _web = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(NavigationDelegate(
        onPageFinished: (_) { if (mounted) setState(() => _loading = false); },
        onNavigationRequest: (req) {
          final u = Uri.tryParse(req.url);
          if (u != null && u.host.contains('wayibenin.com') && u.queryParameters.containsKey('paiement')) {
            _verify();
            return NavigationDecision.prevent;
          }
          return NavigationDecision.navigate;
        },
      ))
      ..loadRequest(Uri.parse(widget.url));
  }

  Future<void> _verify() async {
    if (_verifying) return;
    setState(() { _verifying = true; _error = null; });
    try {
      await Api.instance.post('/payments/verify', {'orderId': widget.orderId});
      if (mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) setState(() { _verifying = false; _error = e.message; });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          leading: IconButton(icon: const Icon(Ic.close), onPressed: () => Navigator.of(context).pop(false)),
          title: Text('Paiement sécurisé', style: h3()),
        ),
        body: Stack(children: [
          WebViewWidget(controller: _web),
          if (_loading || _verifying) Container(color: Colors.white70, alignment: Alignment.center, child: const CircularProgressIndicator(color: C.brand)),
          if (_error != null)
            Positioned(
              left: 16, right: 16, bottom: 24,
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Notice(_error!),
                const SizedBox(height: 10),
                PrimaryButton(label: "J'ai payé, vérifier", onPressed: _verify),
              ]),
            ),
        ]),
      );
}
