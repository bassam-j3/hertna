import 'package:flutter/material.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../../core/utils/display.dart';
import '../../domain/entities/swap.dart';

class SwapCard extends StatelessWidget {
  final SwapSnapshot swap;
  final VoidCallback onTap;

  const SwapCard({super.key, required this.swap, required this.onTap});

  Color _statusColor() {
    switch (swap.status) {
      case SwapStatus.pending:
        return AppColors.accent;
      case SwapStatus.accepted:
        return AppColors.primary;
      case SwapStatus.active:
        return AppColors.primaryDeep;
      case SwapStatus.completed:
        return AppColors.success;
      case SwapStatus.cancelled:
        return AppColors.error;
    }
  }

  @override
  Widget build(BuildContext context) {
    final terms = swap.terms ?? swap.proposedTerms;
    final counterpart = swap.counterpartRole?.label ?? 'الطرف الآخر';
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      swap.displayTitle,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        height: 1.4,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 9,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: _statusColor().withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      swap.status.label,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: _statusColor(),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                'دورك: ${swap.myRole.label} • الطرف الآخر: $counterpart',
                style: const TextStyle(
                  fontSize: 12.5,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                terms == null
                    ? 'لم تُقترح شروط بعد'
                    : '${terms.assistanceKind?.label ?? 'شروط'} • النسخة ${terms.version}',
                style: const TextStyle(
                  fontSize: 12.5,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 4,
                children: [
                  if (swap.caseHold)
                    const _Tag(label: 'موقوف بنزاع', color: AppColors.error),
                  if (swap.hasPendingProposal)
                    const _Tag(
                      label: 'تعديل شروط بانتظار الإقرار',
                      color: AppColors.accent,
                    ),
                  if (swap.status == SwapStatus.active)
                    _Tag(
                      label:
                          'تسليم: ${swap.confirmationState.handover.length}/2',
                      color: AppColors.textSecondary,
                    ),
                  if (swap.status == SwapStatus.active)
                    _Tag(
                      label:
                          'إنجاز: ${swap.confirmationState.fulfillment.length}/2',
                      color: AppColors.textSecondary,
                    ),
                  _Tag(
                    label: 'آخر تحديث ${relativeTime(swap.updatedAt ?? swap.createdAt)}',
                    color: AppColors.textMuted,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Tag extends StatelessWidget {
  final String label;
  final Color color;

  const _Tag({required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 10.5, color: color),
      ),
    );
  }
}
