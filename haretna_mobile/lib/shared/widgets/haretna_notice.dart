import 'package:flutter/material.dart';

import '../../core/theme/haretna_colors.dart';
import 'haretna_pill.dart';

/// Inline information / warning / error banner (offline notices, validation
/// errors, privacy notes). Theme-aware in light and dark mode.
class HaretnaNotice extends StatelessWidget {
  final String text;
  final IconData icon;
  final HaretnaTone tone;
  final EdgeInsetsGeometry margin;

  const HaretnaNotice({
    super.key,
    required this.text,
    this.icon = Icons.info_outline_rounded,
    this.tone = HaretnaTone.neutral,
    this.margin = EdgeInsets.zero,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final colors = tone == HaretnaTone.neutral
        ? (background: c.surfaceLow, foreground: c.textSecondary)
        : haretnaToneColors(context, tone);
    return Container(
      width: double.infinity,
      margin: margin,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Icon(icon, size: 18, color: colors.foreground),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                fontSize: 13,
                height: 1.55,
                color: tone == HaretnaTone.neutral
                    ? c.textSecondary
                    : colors.foreground,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
