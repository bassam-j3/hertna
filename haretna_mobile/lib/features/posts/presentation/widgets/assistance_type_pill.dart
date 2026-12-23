import 'package:flutter/material.dart';

import '../../../../shared/widgets/haretna_pill.dart';
import '../../../swaps/domain/entities/swap.dart' show AssistanceKind;

IconData assistanceIcon(AssistanceKind kind) => switch (kind) {
      AssistanceKind.donation => Icons.card_giftcard_rounded,
      AssistanceKind.loan => Icons.sync_alt_rounded,
      AssistanceKind.service => Icons.handshake_outlined,
    };

/// The kind of help the requester asked for.
class AssistanceTypePill extends StatelessWidget {
  final AssistanceKind type;

  const AssistanceTypePill({super.key, required this.type});

  @override
  Widget build(BuildContext context) => HaretnaPill(
        key: Key('assistance_${type.code}'),
        label: type.label,
        icon: assistanceIcon(type),
        tone: HaretnaTone.gold,
      );
}
