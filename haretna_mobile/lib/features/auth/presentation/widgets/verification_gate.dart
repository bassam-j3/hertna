import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../shared/widgets/haretna_notice.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../domain/entities/user.dart';
import '../controllers/auth_controller.dart';

/// A self-registered account the neighborhood committee has not verified: it
/// may browse, and the server refuses everything else.
bool isUnverified(User? user) => user != null && !user.isVerifiedResident;

/// Call before any community action. Explains the restriction and returns
/// false while the account is not verified.
bool ensureVerified(BuildContext context, WidgetRef ref) {
  final user = ref.read(authControllerProvider).user;
  if (!isUnverified(user)) return true;
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(
          user!.isPendingVerification
              ? 'حسابك بانتظار توثيق لجنة الحي. ستُفتح لك صلاحية النشر والمساعدة بعد الموافقة.'
              : 'لم تعتمد لجنة الحي طلب تسجيلك، لذلك يمكنك التصفح فقط. راجع لجنة حيك.',
        ),
      ),
    );
  // The decision may have been made since the last read.
  ref.read(authControllerProvider.notifier).refreshUser();
  return false;
}

/// Read-only reminder on top of Home and Profile; empty once verified.
class VerificationBanner extends ConsumerWidget {
  final EdgeInsetsGeometry margin;

  const VerificationBanner({super.key, this.margin = EdgeInsets.zero});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider.select((s) => s.user));
    if (user == null || user.isVerifiedResident) return const SizedBox.shrink();
    final reason = user.verificationReason?.trim() ?? '';
    return HaretnaNotice(
      key: const Key('verification_banner'),
      icon: user.isPendingVerification
          ? Icons.hourglass_top_rounded
          : Icons.gpp_maybe_outlined,
      tone: HaretnaTone.urgent,
      margin: margin,
      text: user.isPendingVerification
          ? 'حسابك بانتظار توثيق لجنة الحي — يمكنك التصفح فقط حالياً.'
          : 'لم تعتمد لجنة الحي طلب تسجيلك — يمكنك التصفح فقط.'
              '${reason.isEmpty ? '' : ' السبب: $reason'}',
    );
  }
}
