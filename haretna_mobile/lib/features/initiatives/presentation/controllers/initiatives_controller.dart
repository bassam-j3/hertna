import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../data/repositories/initiatives_repository_impl.dart';
import '../../domain/entities/initiative.dart';

/// Initiatives for the signed-in viewer: running and upcoming ones first
/// (the viewer's own neighborhood before others, then by date), past ones last.
final initiativesProvider =
    FutureProvider.autoDispose<List<Initiative>>((ref) async {
  // Membership is per viewer, so another account must read again.
  final viewer = ref.watch(
    authControllerProvider
        .select((s) => (id: s.user?.id, hood: s.user?.neighborhoodId)),
  );
  final rows = await ref.watch(initiativesRepositoryProvider).getInitiatives();
  return sortInitiatives(rows, viewer.hood);
});

List<Initiative> sortInitiatives(List<Initiative> rows, String? homeId) {
  int compare(Initiative a, Initiative b) {
    if (a.status.isOpen != b.status.isOpen) return a.status.isOpen ? -1 : 1;
    if (a.status.isOpen) {
      final aHome = homeId != null && a.neighborhoodId == homeId;
      final bHome = homeId != null && b.neighborhoodId == homeId;
      if (aHome != bHome) return aHome ? -1 : 1;
    }
    final aStart = a.startsAt?.millisecondsSinceEpoch ?? 0;
    final bStart = b.startsAt?.millisecondsSinceEpoch ?? 0;
    return a.status.isOpen
        ? aStart.compareTo(bStart)
        : bStart.compareTo(aStart);
  }

  return [...rows]..sort(compare);
}

final initiativeDetailProvider =
    FutureProvider.autoDispose.family<Initiative, String>((ref, id) {
  ref.watch(authControllerProvider.select((s) => s.user?.id));
  return ref.watch(initiativesRepositoryProvider).getInitiative(id);
});

final initiativeVenueProvider =
    FutureProvider.autoDispose.family<String?, String>((ref, id) {
  ref.watch(authControllerProvider.select((s) => s.user?.id));
  return ref.watch(initiativesRepositoryProvider).getVenue(id);
});
