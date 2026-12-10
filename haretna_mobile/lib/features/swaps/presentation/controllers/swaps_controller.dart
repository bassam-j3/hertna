import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/swaps_repository_impl.dart';
import '../../domain/repositories/swaps_repository.dart';
import 'swaps_state.dart';

final swapsControllerProvider =
    StateNotifierProvider<SwapsController, SwapsState>((ref) {
  ref.watch(sessionEpochProvider);
  final repository = ref.watch(swapsRepositoryProvider);
  final controller = SwapsController(repository: repository);
  controller.loadMySwaps();
  return controller;
});

class SwapsController extends StateNotifier<SwapsState> {
  final SwapsRepository repository;

  SwapsController({required this.repository}) : super(const SwapsState());

  Future<void> loadMySwaps() async {
    final hasRows = state.asRequester.isNotEmpty || state.asHelper.isNotEmpty;
    state = state.copyWith(
      status: hasRows ? state.status : SwapsStatus.loading,
      isRefreshing: hasRows,
      clearError: true,
    );
    try {
      final result = await repository.getMySwaps();
      if (!mounted) return;
      state = SwapsState(
        status: SwapsStatus.loaded,
        asRequester: result.asRequester,
        asHelper: result.asHelper,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        status: hasRows ? SwapsStatus.loaded : SwapsStatus.error,
        isRefreshing: false,
        errorMessage: failure.message,
      );
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(
        status: hasRows ? SwapsStatus.loaded : SwapsStatus.error,
        isRefreshing: false,
        errorMessage: 'تعذر تحميل التبادلات. لم يتم افتراض أي نجاح.',
      );
    }
  }

  Future<void> refresh() => loadMySwaps();
}
