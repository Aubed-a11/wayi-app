import 'package:flutter/material.dart';
import '../../core/theme.dart';

/// Éléments visuels communs aux espaces pro (restaurant et livreur) :
/// grand en-tête dégradé, tuiles de chiffres, titres de section, puces de filtre.

/// En-tête dégradé pleine largeur, avec halos décoratifs et un contenu libre en bas
class ProHero extends StatelessWidget {
  final Widget? leading;
  final String? overline;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final Widget? bottom;
  final bool dark;
  const ProHero({super.key, this.leading, this.overline, required this.title, this.subtitle, this.trailing, this.bottom, this.dark = false});

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.of(context).padding.top;
    return Container(
      decoration: BoxDecoration(
        gradient: dark
            ? const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF2A2F3A), Color(0xFF15181F)])
            : brandGradient,
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(30)),
        boxShadow: [BoxShadow(color: (dark ? Colors.black : C.brandDark).withValues(alpha: 0.22), blurRadius: 24, offset: const Offset(0, 10))],
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(children: [
        Positioned(right: -50, top: -40, child: _halo(190, 0.12)),
        Positioned(left: -30, bottom: -70, child: _halo(160, 0.08)),
        Padding(
          padding: EdgeInsets.fromLTRB(20, top + 16, 20, 22),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              if (leading != null) ...[leading!, const SizedBox(width: 12)],
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (overline != null) Text(overline!, style: font(size: 12.5, weight: FontWeight.w600, color: Colors.white.withValues(alpha: 0.82))),
                  Text(title, style: font(size: 22, weight: FontWeight.w800, color: Colors.white, height: 1.15, spacing: -0.3), maxLines: 2, overflow: TextOverflow.ellipsis),
                  if (subtitle != null) ...[
                    const SizedBox(height: 3),
                    Text(subtitle!, style: font(size: 12.5, weight: FontWeight.w500, color: Colors.white.withValues(alpha: 0.85)), maxLines: 2, overflow: TextOverflow.ellipsis),
                  ],
                ]),
              ),
              if (trailing != null) trailing!,
            ]),
            if (bottom != null) ...[const SizedBox(height: 18), bottom!],
          ]),
        ),
      ]),
    );
  }

  Widget _halo(double size, double alpha) => Container(
        width: size, height: size,
        decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: alpha)),
      );
}

/// Bouton rond translucide pour l'en-tête
class HeroIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;
  final String? tooltip;
  const HeroIconButton({super.key, required this.icon, this.onTap, this.tooltip});
  @override
  Widget build(BuildContext context) => Tooltip(
        message: tooltip ?? '',
        child: Material(
          color: Colors.white.withValues(alpha: 0.18),
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: SizedBox(width: 42, height: 42, child: Icon(icon, size: 20, color: Colors.white)),
          ),
        ),
      );
}

/// Avatar rond à initiales, cerclé de blanc (pour l'en-tête)
class HeroAvatar extends StatelessWidget {
  final String name;
  final double size;
  const HeroAvatar(this.name, {super.key, this.size = 52});
  @override
  Widget build(BuildContext context) {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    final initials = parts.isEmpty ? 'W' : parts.take(2).map((p) => p[0].toUpperCase()).join();
    return Container(
      width: size, height: size, alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.white.withValues(alpha: 0.22),
        border: Border.all(color: Colors.white.withValues(alpha: 0.55), width: 2),
      ),
      child: Text(initials, style: font(size: size * 0.34, weight: FontWeight.w800, color: Colors.white)),
    );
  }
}

/// Petite tuile translucide dans l'en-tête (chiffre + libellé)
class HeroStat extends StatelessWidget {
  final String value, label;
  final IconData? icon;
  final bool highlight;
  const HeroStat({super.key, required this.value, required this.label, this.icon, this.highlight = false});
  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          padding: const EdgeInsets.fromLTRB(12, 11, 10, 11),
          decoration: BoxDecoration(
            color: highlight ? Colors.white : Colors.white.withValues(alpha: 0.16),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: Colors.white.withValues(alpha: highlight ? 1 : 0.22)),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              if (icon != null) ...[Icon(icon, size: 14, color: highlight ? C.brand : Colors.white.withValues(alpha: 0.9)), const SizedBox(width: 5)],
              Expanded(child: Text(label, style: font(size: 11, weight: FontWeight.w600, color: highlight ? C.ink2 : Colors.white.withValues(alpha: 0.85)), maxLines: 1, overflow: TextOverflow.ellipsis)),
            ]),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(value, style: font(size: 18, weight: FontWeight.w800, color: highlight ? C.ink : Colors.white, spacing: -0.3), maxLines: 1),
            ),
          ]),
        ),
      );
}

/// Tuile blanche de chiffre, avec icône dans un carré coloré
class ProStat extends StatelessWidget {
  final IconData icon;
  final String value, label;
  final Color tone;
  const ProStat({super.key, required this.icon, required this.value, required this.label, this.tone = C.brand});
  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: cardBox(radius: 20),
          child: Row(children: [
            Container(
              width: 40, height: 40,
              decoration: BoxDecoration(color: tone.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
              child: Icon(icon, size: 19, color: tone),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: font(size: 16, weight: FontWeight.w800, spacing: -0.2), maxLines: 1)),
                const SizedBox(height: 1),
                Text(label, style: small(), maxLines: 2, overflow: TextOverflow.ellipsis),
              ]),
            ),
          ]),
        ),
      );
}

/// Titre de section avec action facultative
class ProSection extends StatelessWidget {
  final String title;
  final String? count;
  final Widget? trailing;
  const ProSection(this.title, {super.key, this.count, this.trailing});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 22, bottom: 12),
        child: Row(children: [
          Text(title, style: font(size: 17, weight: FontWeight.w800, spacing: -0.2)),
          if (count != null) ...[
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(color: C.surface, borderRadius: BorderRadius.circular(999)),
              child: Text(count!, style: font(size: 12, weight: FontWeight.w700, color: C.ink2)),
            ),
          ],
          const Spacer(),
          if (trailing != null) trailing!,
        ]),
      );
}

/// Puce de filtre (avec compteur)
class FilterPill extends StatelessWidget {
  final String label;
  final int? count;
  final bool on;
  final Color dot;
  final VoidCallback onTap;
  const FilterPill({super.key, required this.label, this.count, required this.on, required this.onTap, this.dot = C.brand});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(right: 8),
        child: Material(
          color: on ? C.ink : Colors.white,
          borderRadius: BorderRadius.circular(999),
          child: InkWell(
            borderRadius: BorderRadius.circular(999),
            onTap: onTap,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(999), border: Border.all(color: on ? C.ink : C.line)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Container(width: 7, height: 7, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
                const SizedBox(width: 7),
                Text(label, style: font(size: 13, weight: FontWeight.w700, color: on ? Colors.white : C.ink)),
                if (count != null && count! > 0) ...[
                  const SizedBox(width: 6),
                  Container(
                    constraints: const BoxConstraints(minWidth: 20),
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                    decoration: BoxDecoration(color: on ? Colors.white.withValues(alpha: 0.2) : C.surface, borderRadius: BorderRadius.circular(999)),
                    child: Text('$count', textAlign: TextAlign.center, style: font(size: 11.5, weight: FontWeight.w800, color: on ? Colors.white : C.ink2)),
                  ),
                ],
              ]),
            ),
          ),
        ),
      );
}

/// Ligne de réglage dans une carte (icône colorée, libellé, chevron implicite)
class ProTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? hint;
  final Color tone;
  final VoidCallback? onTap;
  final bool danger;
  const ProTile({super.key, required this.icon, required this.label, this.hint, this.tone = C.brand, this.onTap, this.danger = false});
  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          child: Row(children: [
            Container(
              width: 38, height: 38,
              decoration: BoxDecoration(color: (danger ? C.danger : tone).withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
              child: Icon(icon, size: 18, color: danger ? C.danger : tone),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: font(size: 14.5, weight: FontWeight.w700, color: danger ? C.danger : C.ink)),
                if (hint != null) Text(hint!, style: small()),
              ]),
            ),
          ]),
        ),
      );
}

/// Pastille d'état (point + texte) sur fond teinté
class StatusDot extends StatelessWidget {
  final String label;
  final Color color;
  const StatusDot(this.label, {super.key, required this.color});
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(999)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 7, height: 7, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
          const SizedBox(width: 6),
          Text(label, style: font(size: 11.5, weight: FontWeight.w800, color: color)),
        ]),
      );
}
