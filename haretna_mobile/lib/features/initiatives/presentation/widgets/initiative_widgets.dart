import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../core/utils/display.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../domain/entities/initiative.dart';

class InitiativeStatusPill extends StatelessWidget {
  final InitiativeStatus status;

  const InitiativeStatusPill(this.status, {super.key});

  @override
  Widget build(BuildContext context) {
    return HaretnaPill(
      label: status.label,
      icon: switch (status) {
        InitiativeStatus.upcoming => Icons.event_outlined,
        InitiativeStatus.active => Icons.bolt_rounded,
        InitiativeStatus.completed => Icons.check_circle_outline_rounded,
        InitiativeStatus.cancelled => Icons.cancel_outlined,
        InitiativeStatus.unknown => Icons.help_outline_rounded,
      },
      tone: switch (status) {
        InitiativeStatus.upcoming => HaretnaTone.gold,
        InitiativeStatus.active => HaretnaTone.primary,
        InitiativeStatus.cancelled => HaretnaTone.error,
        _ => HaretnaTone.neutral,
      },
    );
  }
}

/// Participant count, with a bar when the initiative has a limit.
class InitiativeParticipants extends StatelessWidget {
  final Initiative initiative;

  const InitiativeParticipants(this.initiative, {super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final capacity = initiative.capacity;
    final count = initiative.participantCount;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        InitiativeFact(
          icon: Icons.groups_outlined,
          text: capacity == null
              ? 'عدد المشاركين: $count'
              : 'عدد المشاركين: $count من $capacity${initiative.isFull ? ' (اكتمل العدد)' : ''}',
        ),
        if (capacity != null) ...[
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: (count / capacity).clamp(0, 1).toDouble(),
              minHeight: 6,
              color: c.primary,
              backgroundColor: c.surfaceHigh,
            ),
          ),
        ],
      ],
    );
  }
}

class InitiativeFact extends StatelessWidget {
  final IconData icon;
  final String text;

  const InitiativeFact({super.key, required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 16, color: c.textMuted),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 13,
              height: 1.4,
              color: c.textSecondary,
            ),
          ),
        ),
      ],
    );
  }
}

class InitiativeCard extends StatelessWidget {
  final Initiative initiative;
  final VoidCallback onTap;

  const InitiativeCard({
    super.key,
    required this.initiative,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final radius = BorderRadius.circular(16);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Material(
        color: c.card,
        shape: RoundedRectangleBorder(
          borderRadius: radius,
          side: BorderSide(
            color:
                context.isDarkMode ? c.border : c.border.withValues(alpha: 0.5),
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    InitiativeStatusPill(initiative.status),
                    HaretnaPill(
                      label: initiative.categoryLabel,
                      tone: HaretnaTone.neutral,
                    ),
                    if (initiative.isJoined)
                      const HaretnaPill(
                        label: 'أنت مشارك',
                        icon: Icons.check_rounded,
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  initiative.title,
                  style: TextStyle(
                    fontSize: 16,
                    height: 1.4,
                    fontWeight: FontWeight.bold,
                    color: c.textPrimary,
                  ),
                ),
                if (initiative.description.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    initiative.description,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 13.5,
                      height: 1.6,
                      color: c.textSecondary,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                if (initiative.neighborhoodLabel != null) ...[
                  InitiativeFact(
                    icon: Icons.location_on_outlined,
                    text: initiative.neighborhoodLabel!,
                  ),
                  const SizedBox(height: 6),
                ],
                if (initiative.startsAt != null) ...[
                  InitiativeFact(
                    icon: Icons.schedule_rounded,
                    text: formatDateTime(initiative.startsAt),
                  ),
                  const SizedBox(height: 6),
                ],
                InitiativeParticipants(initiative),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
