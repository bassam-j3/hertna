import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/controllers/swap_detail_controller.dart';

import 'fakes/fake_repositories.dart';

Map<String, dynamic> _snapshotJson({
  required String role,
  Object? postId,
  List<String> actions = const ['reopen'],
}) {
  return <String, dynamic>{
    'id': 's9',
    'title': 'تبادل ملغى',
    'status': 'CANCELLED',
    'version': 3,
    'myRole': role,
    'allowedActions': actions,
    if (postId != null) 'postId': postId,
  };
}

void main() {
  group('SwapSnapshot.postId', () {
    test('is parsed from the requester snapshot', () {
      final swap = SwapSnapshot.fromJson(
        _snapshotJson(role: 'requester', postId: 'p42'),
      );
      expect(swap?.postId, 'p42');
    });

    test('is never kept for a helper view, even if present', () {
      final swap = SwapSnapshot.fromJson(
        _snapshotJson(role: 'helper', postId: 'p42'),
      );
      expect(swap, isNotNull);
      expect(swap!.postId, isNull);
    });

    test('is null when missing or malformed', () {
      expect(
        SwapSnapshot.fromJson(_snapshotJson(role: 'requester'))?.postId,
        isNull,
      );
      expect(
        SwapSnapshot.fromJson(_snapshotJson(role: 'requester', postId: ''))
            ?.postId,
        isNull,
      );
      expect(
        SwapSnapshot.fromJson(_snapshotJson(role: 'requester', postId: 7))
            ?.postId,
        isNull,
      );
    });
  });

  group('reopen', () {
    SwapDetailController controllerFor(FakeSwapsRepository repository) {
      return SwapDetailController(
        repository: repository,
        swapId: 's9',
        onListChanged: () {},
      );
    }

    test('uses the postId carried by the requester snapshot', () async {
      final repository = FakeSwapsRepository(
        swap: SwapSnapshot.fromJson(
          _snapshotJson(role: 'requester', postId: 'p42'),
        )!,
      );
      final controller = controllerFor(repository);
      addTearDown(controller.dispose);

      await controller.load();
      expect(controller.state.reopenPostId, 'p42');

      expect(await controller.reopenRequest(), isTrue);
      expect(repository.lastReopenPostId, 'p42');
    });

    test('is unavailable when the server does not allow reopen', () async {
      final repository = FakeSwapsRepository(
        swap: SwapSnapshot.fromJson(
          _snapshotJson(role: 'requester', postId: 'p42', actions: const []),
        )!,
      );
      final controller = controllerFor(repository);
      addTearDown(controller.dispose);

      await controller.load();
      expect(controller.state.reopenPostId, isNull);
      expect(await controller.reopenRequest(), isFalse);
      expect(repository.lastReopenPostId, isNull);
    });

    test('is unavailable without a postId in the snapshot', () async {
      final repository = FakeSwapsRepository(
        swap: SwapSnapshot.fromJson(_snapshotJson(role: 'requester'))!,
      );
      final controller = controllerFor(repository);
      addTearDown(controller.dispose);

      await controller.load();
      expect(controller.state.reopenPostId, isNull);
      expect(await controller.reopenRequest(), isFalse);
      expect(repository.statusMutationCount, 0);
    });
  });
}
