import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/initiatives/data/datasources/initiatives_remote_data_source.dart';
import 'package:haretna_mobile/features/initiatives/data/repositories/initiatives_repository_impl.dart';
import 'package:haretna_mobile/features/initiatives/domain/entities/initiative.dart';
import 'package:haretna_mobile/features/initiatives/presentation/controllers/initiatives_controller.dart';
import 'package:haretna_mobile/features/initiatives/presentation/screens/initiative_detail_screen.dart';
import 'package:haretna_mobile/features/initiatives/presentation/screens/initiatives_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

const _noVenue = 'لم يُحدَّد مكان اللقاء بعد';

Initiative _item(
  String id, {
  InitiativeStatus status = InitiativeStatus.upcoming,
  int count = 3,
  int? capacity = 10,
  bool joined = false,
  String hood = 'n1',
  int day = 1,
  String? cancelReason,
}) =>
    Initiative(
      id: id,
      title: 'مبادرة $id',
      description: 'وصف المبادرة',
      categoryLabel: 'تنظيف',
      status: status,
      neighborhoodId: hood,
      neighborhoodLabel: 'الميدان، دمشق',
      participantCount: count,
      capacity: capacity,
      isJoined: joined,
      startsAt: DateTime(2027, 1, day, 10),
      cancelReason: cancelReason,
    );

/// A `GET /initiatives` row exactly as the backend's `safeInitiative` emits it.
Map<String, dynamic> _row(String id, {String? moderation = 'APPROVED'}) => {
      'id': id,
      'title': 'تنظيف الحديقة',
      'description': 'نلتقي صباحاً',
      'category': 'CLEANUP',
      'categoryLabel': '',
      'date': '2027-01-05',
      'time': '10:00',
      'status': 'UPCOMING',
      if (moderation != null) 'moderationStatus': moderation,
      'maxParticipants': 12,
      'capacity': 12,
      'neighborhoodId': 'n1',
      'neighborhood': {'id': 'n1', 'city': 'دمشق', 'name': 'الميدان'},
      'participantCount': 4,
      'myMembership': 'JOINED',
      'scheduledStartAt': '2027-01-05T08:00:00.000Z',
      'scheduledEndAt': '2027-01-05T10:00:00.000Z',
      'cancelReason': null,
    };

void main() {
  setUpAll(configureTestFonts);

  group('data', () {
    InitiativesRepositoryImpl repository(JsonAdapter adapter) =>
        InitiativesRepositoryImpl(InitiativesRemoteDataSource(jsonDio(adapter)));

    test('parses backend rows and leaves out unapproved ones', () async {
      final adapter = JsonAdapter((_) => (
            status: 200,
            body: [_row('a'), _row('b', moderation: 'PENDING'),
              _row('c', moderation: null)],
          ));
      final rows = await repository(adapter).getInitiatives();
      expect(adapter.requests.single.path, '/initiatives');
      expect(rows.map((r) => r.id), ['a', 'c']);
      final row = rows.first;
      expect(row.status, InitiativeStatus.upcoming);
      expect(row.categoryLabel, 'تنظيف');
      expect(row.neighborhoodLabel, 'الميدان، دمشق');
      expect((row.participantCount, row.capacity, row.isJoined), (4, 12, true));
      expect(row.startsAt, DateTime.utc(2027, 1, 5, 8));
    });

    test('join and leave use the membership endpoint', () async {
      final adapter =
          JsonAdapter((_) => (status: 200, body: {'membership': 'JOINED'}));
      final repo = repository(adapter);
      await repo.join('a');
      await repo.leave('a');
      expect(adapter.requests.map((r) => '${r.method} ${r.path}'), [
        'PUT /initiatives/a/membership',
        'DELETE /initiatives/a/membership',
      ]);
    });

    test('refusals are specific; an unpublished place is not an error',
        () async {
      final full = repository(JsonAdapter(
          (_) => (status: 409, body: {'detail': 'INITIATIVE_FULL'})));
      await expectLater(
        full.join('a'),
        throwsA(isA<ConflictFailure>()
            .having((f) => f.message, 'message', contains('اكتمل عدد'))),
      );
      final hidden =
          repository(JsonAdapter((_) => (status: 403, body: null)));
      expect(await hidden.getVenue('a'), isNull);
      final shared = repository(JsonAdapter(
          (_) => (status: 200, body: {'location': 'الحديقة', 'venueVersion': 1})));
      expect(await shared.getVenue('a'), 'الحديقة');
    });

    test('open first, own neighborhood before others, past last', () {
      final sorted = sortInitiatives([
        _item('past', status: InitiativeStatus.completed),
        _item('other', hood: 'n2', day: 1),
        _item('late', day: 9),
        _item('soon', day: 2),
      ], 'n1');
      expect(sorted.map((i) => i.id), ['soon', 'late', 'other', 'past']);
    });
  });

  group('app', () {
    Future<void> pumpApp(
      WidgetTester tester,
      FakeInitiativesRepository initiatives,
    ) async {
      useTallSurface(tester);
      final posts = FakePostsRepository();
      final swaps = FakeSwapsRepository();
      final container = ProviderContainer(overrides: [
        authOverride(),
        postsOverride(posts),
        neighborhoodsOverride(posts),
        postsRepositoryProvider.overrideWithValue(posts),
        swapsRepositoryProvider.overrideWithValue(swaps),
        swapsOverride(swaps),
        mapTileLayersProvider.overrideWithValue(const []),
        notificationsRepositoryProvider
            .overrideWithValue(FakeNotificationsRepository()),
        initiativesRepositoryProvider.overrideWithValue(initiatives),
      ]);
      addTearDown(container.dispose);
      await pumpRouterApp(tester, container);
      await tester.tap(find.byKey(const Key('home_initiatives')));
      await tester.pumpAndSettle();
    }

    Future<void> open(WidgetTester tester, String id) async {
      await tester.tap(find.byKey(Key('initiative_$id')));
      await tester.pumpAndSettle();
    }

    testWidgets('home banner -> list -> detail, and Back all the way',
        (tester) async {
      await pumpApp(
        tester,
        FakeInitiativesRepository(
            [_item('a'), _item('b', status: InitiativeStatus.completed)]),
      );
      expect(find.byType(InitiativesScreen), findsOneWidget);
      expect(find.text('مبادرة a'), findsOneWidget);
      expect(find.text('الميدان، دمشق'), findsNWidgets(2));
      expect(find.text('عدد المشاركين: 3 من 10'), findsNWidgets(2));
      expect(find.text('مبادرات سابقة'), findsOneWidget);

      await open(tester, 'a');
      expect(find.byType(InitiativeDetailScreen), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(InitiativeDetailScreen), findsNothing);
      expect(find.byType(InitiativesScreen), findsOneWidget);
      await tester.tap(find.byKey(const Key('app_back_button')));
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
    });

    testWidgets('a resident sees every published initiative, as on the web',
        (tester) async {
      Map<String, dynamic> row(String id, String title, String moderation) =>
          {..._row(id, moderation: moderation), 'title': title};
      final adapter = JsonAdapter((_) => (
            status: 200,
            body: [
              row('a', 'حملة تنظيف الحي', 'APPROVED'),
              row('b', 'ورشة إسعافات أولية', 'APPROVED'),
              row('c', 'معرض تبادل الكتب', 'PENDING'),
            ],
          ));
      final rows = await tester.runAsync(
        InitiativesRepositoryImpl(InitiativesRemoteDataSource(jsonDio(adapter)))
            .getInitiatives,
      );
      await pumpApp(tester, FakeInitiativesRepository(rows!));
      expect(find.text('حملة تنظيف الحي'), findsOneWidget);
      expect(find.text('ورشة إسعافات أولية'), findsOneWidget);
      expect(find.text('معرض تبادل الكتب'), findsNothing);
    });

    testWidgets('join shows the place, leave asks first, list is refreshed',
        (tester) async {
      final repo = FakeInitiativesRepository([_item('a')]);
      await pumpApp(tester, repo);
      await open(tester, 'a');
      expect(find.text('حديقة الحي'), findsNothing);

      await tester.tap(find.byKey(const Key('initiative_join')));
      await tester.pumpAndSettle();
      expect(repo.calls, ['join:a']);
      expect(find.text('عدد المشاركين: 4 من 10'), findsOneWidget);
      expect(find.text('حديقة الحي'), findsOneWidget);

      await tester.tap(find.byKey(const Key('app_back_button')));
      await tester.pumpAndSettle();
      expect(find.text('أنت مشارك'), findsOneWidget);

      await open(tester, 'a');
      await tester.tap(find.byKey(const Key('initiative_leave')));
      await tester.pumpAndSettle();
      expect(repo.calls, ['join:a']);
      await tester.tap(find.text('تأكيد الانسحاب'));
      await tester.pumpAndSettle();
      expect(repo.calls, ['join:a', 'leave:a']);
      expect(find.byKey(const Key('initiative_join')), findsOneWidget);
    });

    // Joining must never end in a load error unless the network failed.
    for (final (name, status, body, shown) in [
      ('a place', 200, {'location': 'مركز الحي', 'venueVersion': 1}, 'مركز الحي'),
      ('no place', 200, {'location': null, 'venueVersion': 1}, _noVenue),
      ('a blank place', 200, {'location': '  ', 'venueVersion': 1}, _noVenue),
      ('an unpublished place', 403, {'message': 'x'}, _noVenue),
    ]) {
      testWidgets('joining with $name shows "$shown"', (tester) async {
        final adapter = JsonAdapter((_) => (status: status, body: body));
        final repo = FakeInitiativesRepository([_item('a')])
          ..venue = await tester.runAsync<String?>(
            () => InitiativesRepositoryImpl(
                    InitiativesRemoteDataSource(jsonDio(adapter)))
                .getVenue('a'),
          );
        expect(adapter.requests.single.path, '/initiatives/a/venue');
        await pumpApp(tester, repo);
        await open(tester, 'a');
        await tester.tap(find.byKey(const Key('initiative_join')));
        await tester.pumpAndSettle();
        expect(find.text(shown), findsOneWidget);
        expect(find.textContaining('تعذر'), findsNothing);
      });
    }

    testWidgets('a refused join explains itself and changes nothing',
        (tester) async {
      final repo = FakeInitiativesRepository([_item('a')])
        ..joinFailure = const ConflictFailure('اكتمل عدد المشاركين هنا.');
      await pumpApp(tester, repo);
      await open(tester, 'a');
      await tester.tap(find.byKey(const Key('initiative_join')));
      await tester.pumpAndSettle();
      expect(find.text('اكتمل عدد المشاركين هنا.'), findsOneWidget);
      expect(find.byKey(const Key('initiative_join')), findsOneWidget);
    });

    testWidgets('full, running and cancelled initiatives cannot be joined',
        (tester) async {
      await pumpApp(
        tester,
        FakeInitiativesRepository([
          _item('full', count: 10),
          _item('live', status: InitiativeStatus.active, joined: true),
          _item('off',
              status: InitiativeStatus.cancelled, cancelReason: 'المطر'),
        ]),
      );
      await open(tester, 'full');
      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('initiative_join')))
            .onPressed,
        isNull,
      );
      for (final id in ['live', 'off']) {
        await tester.tap(find.byKey(const Key('app_back_button')));
        await tester.pumpAndSettle();
        await open(tester, id);
        expect(find.byKey(const Key('initiative_join')), findsNothing);
        expect(find.byKey(const Key('initiative_leave')), findsNothing);
      }
      expect(find.textContaining('المطر'), findsOneWidget);
    });

    testWidgets('empty and error states; pull to refresh recovers',
        (tester) async {
      final repo = FakeInitiativesRepository([])
        ..listFailure = const NetworkFailure();
      await pumpApp(tester, repo);
      expect(find.text('تعذر تحميل المبادرات'), findsOneWidget);
      repo.listFailure = null;
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('initiatives_empty')), findsOneWidget);
      repo.items = [_item('a')];
      await tester.fling(find.text('لا توجد مبادرات حالياً'),
          const Offset(0, 1200), 2000);
      await tester.pumpAndSettle();
      expect(find.text('مبادرة a'), findsOneWidget);
    });
  });

  for (final dark in [false, true]) {
    testWidgets('fits a small screen with large text (dark: $dark)',
        (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final repo = FakeInitiativesRepository([_item('a', joined: true)]);
      for (final screen in [
        const InitiativesScreen(),
        const InitiativeDetailScreen(initiativeId: 'a'),
      ]) {
        await tester.pumpWidget(ProviderScope(
          key: UniqueKey(),
          overrides: [
            authOverride(),
            initiativesRepositoryProvider.overrideWithValue(repo),
          ],
          child: MaterialApp(
            theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
            home: MediaQuery(
              data: const MediaQueryData(
                size: Size(320, 640),
                textScaler: TextScaler.linear(1.4),
              ),
              child: Directionality(
                  textDirection: TextDirection.rtl, child: screen),
            ),
          ),
        ));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.text('مبادرة a'), findsOneWidget);
      }
    });
  }
}
