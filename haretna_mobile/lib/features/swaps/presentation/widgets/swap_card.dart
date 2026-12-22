import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../domain/entities/swap.dart';
import 'swap_ui.dart';

/// Timeline-style exchange card (Stitch v2 exchanges dashboard).
///
/// The counterpart is shown by role alias only ('صاحب الطلب' / 'المساعد');
/// names are never rendered here.
class SwapCard extends StatelessWidget {
  final SwapSnapshot swap;
  final VoidCallback onTap;

  const SwapCard({super.key, required this.swap, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final statusColor = swapStatusColor(context, swap.status);
    final terms = swap.terms ?? swap.proposedTerms;
    final counterpart = swap.counterpartRole?.label ?? 'الطرف الآخر';
    final ended = swap.status.isTerminal;
    final needsMe = !ended &&
        (swap.can(SwapAction.proposeTerms) ||
            swap.can(SwapAction.accept) ||
            swap.can(SwapAction.acknowledgeTerms) ||
            swap.can(SwapAction.handover) ||
            swap.can(SwapAction.fulfillment));

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: SwapSurface(
        padding: EdgeInsets.zero,
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: SwapPill(
                              label: swap.status.label,
                              color: statusColor,
                              icon: swapStatusIcon(swap.status),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              relativeTime(swap.updatedAt ?? swap.createdAt),
                              textAlign: TextAlign.end,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11,
                                color: c.textMuted,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 42,
                            height: 42,
                            decoration: BoxDecoration(
                              color: statusColor.withValues(
                                alpha: context.isDarkMode ? 0.2 : 0.1,
                              ),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            alignment: Alignment.center,
                            child: Icon(
                              Icons.swap_horiz_rounded,
                              color: statusColor,
                              size: 22,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  swap.displayTitle,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 15.5,
                                    fontWeight: FontWeight.w700,
                                    height: 1.4,
                                    color: c.textPrimary,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Row(
                                  children: [
                                    Icon(
                                      Icons.person_outline_rounded,
                                      size: 15,
                                      color: c.textSecondary,
                                    ),
                                    const SizedBox(width: 4),
                                    Expanded(
                                      child: Text(
                                        'الطرف الآخر: $counterpart • دورك: ${swap.myRole.label}',
                                        style: TextStyle(
                                          fontSize: 12,
                                          height: 1.4,
                                          color: c.textSecondary,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 2),
                                Row(
                                  children: [
                                    Icon(
                                      Icons.description_outlined,
                                      size: 15,
                                      color: c.textSecondary,
                                    ),
                                    const SizedBox(width: 4),
                                    Expanded(
                                      child: Text(
                                        terms == null
                                            ? 'لم تُقترح شروط بعد'
                                            : '${terms.assistanceKind?.label ?? 'شروط'} • النسخة ${terms.version}',
                                        style: TextStyle(
                                          fontSize: 12,
                                          height: 1.4,
                                          color: c.textSecondary,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      SwapStageProgress(status: swap.status),
                      if (swap.caseHold ||
                          swap.hasPendingProposal ||
                          swap.status == SwapStatus.active) ...[
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            if (swap.caseHold)
                              SwapPill(
                                label: 'موقوف بنزاع',
                                color: c.error,
                                icon: Icons.pause_circle_outline,
                              ),
                            if (swap.hasPendingProposal)
                              SwapPill(
                                label: 'تعديل شروط بانتظار الإقرار',
                                color: c.secondary,
                              ),
                            if (swap.status == SwapStatus.active)
                              SwapPill(
                                label:
                                    'تسليم: ${swap.confirmationState.handover.length}/2',
                                color: c.textSecondary,
                              ),
                            if (swap.status == SwapStatus.active)
                              SwapPill(
                                label:
                                    'إنجاز: ${swap.confirmationState.fulfillment.length}/2',
                                color: c.textSecondary,
                              ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.fromLTRB(14, 10, 10, 10),
                  decoration: BoxDecoration(
                    color: needsMe
                        ? c.primarySurface.withValues(
                            alpha: context.isDarkMode ? 0.6 : 0.55,
                          )
                        : c.surfaceLow,
                    border: Border(
                      top: BorderSide(
                        color: context.isDarkMode
                            ? c.border
                            : c.border.withValues(alpha: 0.4),
                      ),
                    ),
                    borderRadius: const BorderRadius.vertical(
                      bottom: Radius.circular(19),
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        needsMe
                            ? Icons.touch_app_outlined
                            : (ended
                                ? Icons.flag_outlined
                                : Icons.hourglass_empty_rounded),
                        size: 17,
                        color: needsMe ? c.primary : c.textSecondary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          swapNextStep(swap),
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight:
                                needsMe ? FontWeight.w700 : FontWeight.w500,
                            color: needsMe ? c.primary : c.textSecondary,
                          ),
                        ),
                      ),
                      Icon(
                        Icons.chevron_left_rounded,
                        color: c.textMuted,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
