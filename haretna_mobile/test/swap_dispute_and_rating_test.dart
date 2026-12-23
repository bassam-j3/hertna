import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/network/api_failure.dart';
import 'package:haretna_mobile/features/auth/domain/entities/user.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/data/datasources/swaps_remote_data_source.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/swap_detail_screen.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

const _frozenText = 'التبادل مجمّد مؤقتاً لوجود نزاع مفتوح بانتظار قرار اللجنة';

/// A `GET /swaps/:id` answer as the backend's snapshot emits it.
Map<String, dynamic> _json({
  String status = 'ACCEPTED',
  String kind = 'DONATION',
  bool caseHold = false,
  List<String> actions = const [],
  Map<String, dynamic>? received,
  Map<String, dynamic>? given,
}) =>
    {
      'id': 's1',
      'postId': 'p9',
      'title': 'إبرة ديكلون',
      'assistanceType': kind,
      'status': status,
      'version': 4,
      'myRole': 'requester',
      'counterpart': {'alias': 'helper'},
      'terms': {
        'version': 1,
        'assistanceKind': kind,
        'returnRequired': kind == 'LOAN',
        'plannedStartAt': null,
        'dueAt': null,
        'conditions': '',
      },
      'proposedTerms': null,
      'confirmationState': {
        'handover': ['helper'],
        'fulfillment': <String>[],
      },
      'caseHold': caseHold,
      'openCaseId': caseHold ? 'case-1' : null,
      'ratings': {'received': received, 'given': given},
      'allowedActions': actions,
      'termsHistory': <Object>[],
      'createdAt': '2026-12-01T10:00:00.000Z',
      'updatedAt': '2026-12-02T10:00:00.000Z',
    };

/// Reads the snapshot through the real data layer.
Future<SwapSnapshot> _read(Map<String, dynamic> json) =>
    SwapsRepositoryImpl(SwapsRemoteDataSource(
      jsonDio(JsonAdapter((_) => (status: 200, body: json))),
    )).getSwap('s1');

void main() {
  setUpAll(configureTestFonts);

  Future<FakeSwapsRepository> pump(
    WidgetTester tester,
    Map<String, dynamic> json,
  ) async {
    useTallSurface(tester);
    final swap = await tester.runAsync(() => _read(json));
    final swaps = FakeSwapsRepository(swap: swap!);
    await tester.pumpWidget(testApp(
      child: const SwapDetailScreen(swapId: 's1'),
      overrides: [
        authOverride(),
        swapsOverride(swaps),
        swapDetailOverride(swaps),
      ],
    ));
    await tester.pumpAndSettle();
    return swaps;
  }

  test('the data layer keeps every field the screen needs', () async {
    final swap = await _read(_json(
      caseHold: true,
      received: {'rating': 4, 'comment': ' شكراً ', 'createdAt': 'x'},
      given: {'rating': 5, 'comment': null, 'createdAt': 'x'},
    ));
    expect(swap.postId, 'p9');
    expect(swap.assistanceType, AssistanceKind.donation);
    expect(swap.openCaseId, 'case-1');
    expect(swap.receivedRating?.rating, 4);
    expect(swap.receivedRating?.comment, 'شكراً');
    expect(swap.givenRating?.rating, 5);
    expect(swap.givenRating?.comment, isNull);
  });

  group('open dispute', () {
    for (final (kind, status, action, button) in [
      ('DONATION', 'ACCEPTED', 'handover', 'confirm_handover'),
      ('LOAN', 'ACTIVE', 'fulfillment', 'confirm_return'),
    ]) {
      testWidgets('$kind: banner, and no $action until it is resolved',
          (tester) async {
        // Even an older server that still lists the action offers no button.
        await pump(
          tester,
          _json(
              kind: kind,
              status: status,
              caseHold: true,
              actions: [action, 'cancel']),
        );
        expect(find.byKey(const Key('swap_frozen_banner')), findsOneWidget);
        expect(find.text(_frozenText), findsOneWidget);
        expect(find.byKey(Key(button)), findsNothing);
        expect(find.text('تأكيد التسليم'), findsNothing);
        expect(find.text('تأكيد الإرجاع'), findsNothing);
        expect(find.text('إلغاء التبادل'), findsNothing);
        // A second dispute cannot be opened; the open one is one tap away.
        expect(find.text('فتح نزاع'), findsNothing);
        expect(find.byKey(const Key('view_open_dispute')), findsOneWidget);
      });

      testWidgets('$kind: resolved, the step is offered again', (tester) async {
        await pump(tester, _json(kind: kind, status: status, actions: [action]));
        expect(find.byKey(const Key('swap_frozen_banner')), findsNothing);
        expect(find.byKey(Key(button)), findsOneWidget);
        expect(find.byKey(const Key('view_open_dispute')), findsNothing);
        expect(find.text('تأكيد الإنجاز'), findsNothing);
      });
    }

    test('a refused step explains the freeze', () async {
      final repository = SwapsRepositoryImpl(SwapsRemoteDataSource(
        jsonDio(JsonAdapter((_) => (
              status: 409,
              body: {
                'statusCode': 409,
                'message': 'SWAP_RESOURCE_UNAVAILABLE',
                'detail': 'CASE_OPEN',
              },
            ))),
      ));
      expect(swapFrozenMessage, _frozenText);
      await expectLater(
        repository.handover(swapId: 's1', termsVersion: 1, expectedVersion: 1),
        throwsA(predicate((Object e) => '$e'.contains(_frozenText))),
      );
    });
  });

  group('ratings', () {
    testWidgets('the received score and comment are shown', (tester) async {
      await pump(
        tester,
        _json(
          status: 'COMPLETED',
          received: {'rating': 4, 'comment': 'جار متعاون', 'createdAt': 'x'},
        ),
      );
      final received = find.byKey(const Key('rating_received'));
      expect(received, findsOneWidget);
      for (final text in ['4 من 5', 'جار متعاون']) {
        expect(find.descendant(of: received, matching: find.text(text)),
            findsOneWidget);
      }
      // The viewer has not rated yet, so that is still offered.
      expect(find.text('تقييم الطرف الآخر'), findsOneWidget);
    });

    testWidgets('after rating, the button gives way to what was sent',
        (tester) async {
      final swaps = await pump(tester, _json(status: 'COMPLETED'));
      final rated = await tester.runAsync(() => _read(_json(
            status: 'COMPLETED',
            given: {'rating': 5, 'comment': 'شكراً', 'createdAt': 'x'},
          )));
      swaps.swap = rated!;
      await tester.ensureVisible(find.text('تقييم الطرف الآخر'));
      await tester.tap(find.text('تقييم الطرف الآخر'));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.star_outline).last);
      await tester.pump();
      await tester.tap(find.text('إرسال التقييم'));
      await tester.pumpAndSettle();

      expect(swaps.rateCount, 1);
      expect(find.byKey(const Key('rating_given')), findsOneWidget);
      expect(find.text('تقييم الطرف الآخر'), findsNothing);
    });

    testWidgets('profile numbers refresh when the tab is opened',
        (tester) async {
      useTallSurface(tester);
      const before = sampleUser;
      final auth = FakeAuthRepository(currentUser: before);
      final posts = FakePostsRepository();
      final swaps = FakeSwapsRepository();
      final container = ProviderContainer(overrides: [
        authOverride(repository: auth),
        postsOverride(posts),
        neighborhoodsOverride(posts),
        postsRepositoryProvider.overrideWithValue(posts),
        swapsRepositoryProvider.overrideWithValue(swaps),
        swapsOverride(swaps),
        mapTileLayersProvider.overrideWithValue(const []),
        notificationsRepositoryProvider
            .overrideWithValue(FakeNotificationsRepository()),
      ]);
      addTearDown(container.dispose);
      await pumpRouterApp(tester, container);
      await tester.tap(find.text('حسابي').last);
      await tester.pumpAndSettle();
      expect(find.text('4.6'), findsOneWidget);

      // A neighbor's rating arrives while the app stays open.
      auth.currentUser = const User(
        id: 'u1',
        name: 'جار تجريبي',
        role: 'user',
        neighborhoodId: 'n1',
        phoneVerified: true,
        ratingAverage: 3.9,
        ratingCount: 9,
        completedHelpCount: 6,
      );
      await tester.tap(find.text('الرئيسية').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('حسابي').last);
      await tester.pumpAndSettle();
      expect(find.text('3.9'), findsOneWidget);
      expect(find.text('4.6'), findsNothing);
      expect(find.text('9'), findsOneWidget);
      expect(find.text('6'), findsOneWidget);
    });
  });
}
