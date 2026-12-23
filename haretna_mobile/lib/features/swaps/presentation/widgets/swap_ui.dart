import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../domain/entities/swap.dart';

/// Small Stitch v2 building blocks shared by the exchanges dashboard, the
/// swap detail and the dispute screens. Everything reads `context.haretna`,
/// so the same widgets work in light and dark mode.

/// Rounded (20dp) surface card with a hairline border, used for every
/// section of the exchange screens.
class SwapSurface extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? color;
  final Color? borderColor;

  const SwapSurface({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.color,
    this.borderColor,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      width: double.infinity,
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? c.card,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: borderColor ??
              (context.isDarkMode
                  ? c.border
                  : c.border.withValues(alpha: 0.45)),
        ),
        boxShadow: context.isDarkMode
            ? null
            : [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.035),
                  blurRadius: 10,
                  offset: const Offset(0, 2),
                ),
              ],
      ),
      child: child,
    );
  }
}

/// A titled section: tinted icon chip + bold title, then [child].
class SwapSection extends StatelessWidget {
  final String title;
  final IconData icon;
  final Widget child;
  final Color? accent;

  const SwapSection({
    super.key,
    required this.title,
    required this.icon,
    required this.child,
    this.accent,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final tone = accent ?? c.primary;
    return SwapSurface(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color:
                      tone.withValues(alpha: context.isDarkMode ? 0.18 : 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                alignment: Alignment.center,
                child: Icon(icon, size: 18, color: tone),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: c.textPrimary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }
}

enum SwapBannerTone { neutral, info, success, warning, error }

/// Inline notice strip (offline, errors, server notices, holds).
class SwapBanner extends StatelessWidget {
  final SwapBannerTone tone;
  final IconData icon;
  final String text;
  final EdgeInsetsGeometry margin;

  const SwapBanner({
    super.key,
    required this.tone,
    required this.icon,
    required this.text,
    this.margin = const EdgeInsets.only(bottom: 10),
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final (Color bg, Color fg) = switch (tone) {
      SwapBannerTone.neutral => (c.surfaceLow, c.textSecondary),
      SwapBannerTone.info => (c.primarySurface, c.textPrimary),
      SwapBannerTone.success => (c.primarySurface, c.textPrimary),
      SwapBannerTone.warning => (c.urgentHeroBg, c.urgentHeroTitle),
      SwapBannerTone.error => (c.errorContainer, c.onErrorContainer),
    };
    return Container(
      width: double.infinity,
      margin: margin,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: fg),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: TextStyle(fontSize: 12.5, height: 1.5, color: fg),
            ),
          ),
        ],
      ),
    );
  }
}

/// Rounded status/meta pill.
class SwapPill extends StatelessWidget {
  final String label;
  final Color color;
  final IconData? icon;

  const SwapPill({
    super.key,
    required this.label,
    required this.color,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: context.isDarkMode ? 0.18 : 0.1),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.25)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: color),
            const SizedBox(width: 4),
          ],
          Flexible(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Theme-aware colour for a swap status.
Color swapStatusColor(BuildContext context, SwapStatus status) {
  final c = context.haretna;
  switch (status) {
    case SwapStatus.pending:
      return c.secondary;
    case SwapStatus.accepted:
      return c.primary;
    case SwapStatus.active:
      return c.primary;
    case SwapStatus.completed:
      return c.success;
    case SwapStatus.cancelled:
      return c.error;
  }
}

IconData swapStatusIcon(SwapStatus status) {
  switch (status) {
    case SwapStatus.pending:
      return Icons.hourglass_top_rounded;
    case SwapStatus.accepted:
      return Icons.handshake_outlined;
    case SwapStatus.active:
      return Icons.sync_rounded;
    case SwapStatus.completed:
      return Icons.verified_outlined;
    case SwapStatus.cancelled:
      return Icons.block_rounded;
  }
}

/// Dashboard grouping of the server statuses.
enum SwapBucket {
  all('الكل'),
  active('نشطة'),
  waiting('بانتظار'),
  ended('منتهية');

  final String label;

  const SwapBucket(this.label);

  bool contains(SwapSnapshot swap) {
    switch (this) {
      case SwapBucket.all:
        return true;
      case SwapBucket.active:
        return swap.status.isLive;
      case SwapBucket.waiting:
        return swap.status == SwapStatus.pending;
      case SwapBucket.ended:
        return swap.status.isTerminal;
    }
  }
}

/// The next honest step for the viewer, derived only from the server's
/// status and allowed actions (never guessed).
String swapNextStep(SwapSnapshot swap) {
  if (swap.caseHold) return 'موقوف بنزاع — بانتظار قرار المراجعة';
  if (swap.can(SwapAction.proposeTerms) && swap.terms == null) {
    return 'الخطوة التالية: قدّم شروط التبادل';
  }
  if (swap.can(SwapAction.accept) && swap.proposedTerms != null) {
    return 'الخطوة التالية: راجع الشروط المقترحة';
  }
  if (swap.can(SwapAction.acknowledgeTerms)) {
    return 'الخطوة التالية: أقرّ تعديل الشروط';
  }
  if (swap.can(SwapAction.handover)) return 'الخطوة التالية: أكّد التسليم';
  if (swap.can(SwapAction.fulfillment)) return 'الخطوة التالية: أكّد الإرجاع';
  switch (swap.status) {
    case SwapStatus.pending:
      return 'بانتظار الطرف الآخر';
    case SwapStatus.accepted:
    case SwapStatus.active:
      return 'بانتظار تأكيد الطرف الآخر';
    case SwapStatus.completed:
    case SwapStatus.cancelled:
      return 'انتهى التبادل';
  }
}

/// Read-only progress strip: الشروط → التسليم → مكتمل. A loan has one more
/// stage before the last, الإرجاع.
///
/// Purely visual; deliberately uses numbered dots and a plain check so it
/// never looks like (or is counted as) the handover timeline's status icons.
class SwapStageProgress extends StatelessWidget {
  final SwapStatus status;
  final bool needsReturn;
  final bool compact;

  const SwapStageProgress({
    super.key,
    required this.status,
    this.needsReturn = false,
    this.compact = false,
  });

  List<String> get _labels =>
      ['الشروط', 'التسليم', if (needsReturn) 'الإرجاع', 'مكتمل'];

  int get _current {
    switch (status) {
      case SwapStatus.pending:
        return 0;
      case SwapStatus.accepted:
        return 1;
      case SwapStatus.active:
        return 2;
      case SwapStatus.completed:
        return _labels.length;
      case SwapStatus.cancelled:
        return -1;
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final current = _current;
    final cancelled = status == SwapStatus.cancelled;
    final dot = compact ? 18.0 : 22.0;
    return ExcludeSemantics(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < _labels.length; i++)
            Expanded(
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: i == 0
                            ? const SizedBox.shrink()
                            : Container(
                                height: 2,
                                color: !cancelled && i <= current
                                    ? c.primary
                                    : c.border,
                              ),
                      ),
                      _StageDot(
                        size: dot,
                        index: i,
                        done: !cancelled && i < current,
                        current: !cancelled && i == current,
                      ),
                      Expanded(
                        child: i == _labels.length - 1
                            ? const SizedBox.shrink()
                            : Container(
                                height: 2,
                                color: !cancelled && i < current
                                    ? c.primary
                                    : c.border,
                              ),
                      ),
                    ],
                  ),
                  if (!compact) ...[
                    const SizedBox(height: 4),
                    Text(
                      _labels[i],
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight:
                            i == current ? FontWeight.w700 : FontWeight.w500,
                        color: !cancelled && i <= current
                            ? c.textPrimary
                            : c.textMuted,
                      ),
                    ),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _StageDot extends StatelessWidget {
  final double size;
  final int index;
  final bool done;
  final bool current;

  const _StageDot({
    required this.size,
    required this.index,
    required this.done,
    required this.current,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final Color bg;
    final Color fg;
    if (done) {
      bg = c.primaryFill;
      fg = c.onPrimaryFill;
    } else if (current) {
      bg = c.primarySurface;
      fg = c.primary;
    } else {
      bg = c.surfaceLow;
      fg = c.textMuted;
    }
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: bg,
        shape: BoxShape.circle,
        border: Border.all(
          color: current ? c.primary : (done ? c.primaryFill : c.border),
          width: current ? 2 : 1,
        ),
      ),
      alignment: Alignment.center,
      child: done
          ? Icon(Icons.check, size: size * 0.6, color: fg)
          : Text(
              '${index + 1}',
              textScaler: TextScaler.noScaling,
              style: TextStyle(
                fontSize: size * 0.5,
                height: 1,
                fontWeight: FontWeight.w700,
                color: fg,
              ),
            ),
    );
  }
}
