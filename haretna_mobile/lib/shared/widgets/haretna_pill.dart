import 'package:flutter/material.dart';

import '../../core/theme/haretna_colors.dart';

/// Visual tone of a [HaretnaPill] / [HaretnaNotice]. Each tone resolves to a
/// theme-aware background/foreground pair, so callers never pick raw colours.
enum HaretnaTone { primary, neutral, urgent, error, gold }

/// Resolved colours of a [HaretnaTone] in the ambient theme.
({Color background, Color foreground}) haretnaToneColors(
  BuildContext context,
  HaretnaTone tone,
) {
  final c = context.haretna;
  switch (tone) {
    case HaretnaTone.primary:
      return (background: c.primarySurface, foreground: c.primary);
    case HaretnaTone.neutral:
      return (background: c.surfaceHigh, foreground: c.textSecondary);
    case HaretnaTone.urgent:
      return (background: c.urgentHeroBg, foreground: c.urgentHeroTitle);
    case HaretnaTone.error:
      return (background: c.errorContainer, foreground: c.onErrorContainer);
    case HaretnaTone.gold:
      return (
        background: c.brandGold.withValues(alpha: 0.14),
        foreground: c.brandGold,
      );
  }
}

/// Small fully-rounded label (category, urgency, anonymous badge, status).
///
/// Stitch v2 "label-sm" chip: 12px semibold text, optional leading icon.
class HaretnaPill extends StatelessWidget {
  final String label;
  final IconData? icon;
  final HaretnaTone tone;

  const HaretnaPill({
    super.key,
    required this.label,
    this.icon,
    this.tone = HaretnaTone.primary,
  });

  @override
  Widget build(BuildContext context) {
    final colors = haretnaToneColors(context, tone);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: colors.foreground),
            const SizedBox(width: 4),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                height: 1.3,
                fontWeight: FontWeight.w600,
                color: colors.foreground,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
