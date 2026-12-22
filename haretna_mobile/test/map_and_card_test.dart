import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/map/domain/neighborhood_clusters.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/map/presentation/screens/map_screen.dart';
import 'package:haretna_mobile/features/posts/domain/entities/neighborhood.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

const _midan = Neighborhood(
  id: 'n1',
  city: 'مدينة الاختبار',
  name: 'حي الاختبار',
  slug: 'test-neighborhood',
  centroidLat: 33.4975,
  centroidLng: 36.2985,
);

const _mezzeh = Neighborhood(
  id: 'n2',
  city: 'مدينة الاختبار',
  name: 'حي ثانٍ',
  slug: 'second',
  centroidLat: 33.5040,
  centroidLng: 36.2500,
);

const _secondPost = Post(
  id: 'p3',
  title: 'مساعدة في حمل أغراض',
  description: '',
  category: 'نقل',
  urgent: true,
  location: '',
  isAnonymous: false,
  user: PostAuthor(id: 'u3', name: 'جار ثالث'),
  neighborhood: PublicNeighborhood(
    id: 'n2',
    city: 'مدينة الاختبار',
    name: 'حي ثانٍ',
    slug: 'second',
  ),
  distanceBand: DistanceBand.nearby,
);

const _anonymousInN1 = Post(
  id: 'p4',
  title: 'طلب مجهول',
  description: '',
  category: 'FOOD',
  urgent: false,
  location: '',
  isAnonymous: true,
  anonymousCategory: NeedCategory.food,
  anonymousNeed: NeedKind.item,
  anonymousQuantity: 1,
  neighborhood: PublicNeighborhood(
    id: 'n1',
    city: 'مدينة الاختبار',
    name: 'حي الاختبار',
    slug: 'test-neighborhood',
  ),
  distanceBand: DistanceBand.sameNeighborhood,
);

FakePostsRepository _mappedRepository() => FakePostsRepository(
      posts: const [samplePost, _anonymousInN1, _secondPost, anonymousPost],
      neighborhoods: const [_midan, _mezzeh],
    );

void main() {
  setUpAll(configureTestFonts);

  group('clusterPostsByNeighborhood', () {
    test('groups by canonical neighborhood and skips unplaceable posts', () {
      final clusters = clusterPostsByNeighborhood(
        const [samplePost, _anonymousInN1, _secondPost, anonymousPost],
        const [_midan, _mezzeh],
      );
      expect(clusters.map((c) => c.neighborhood.id), ['n1', 'n2']);
      expect(clusters.first.posts.map((p) => p.id), ['p1', 'p4']);
      expect(clusters.first.hasUrgent, isFalse);
      expect(clusters.last.hasUrgent, isTrue);
      expect(clusters.first.point.latitude, 33.4975);
    });

    test('neighborhoods without a centroid are never drawn', () {
      final clusters = clusterPostsByNeighborhood(
        const [samplePost],
        const [sampleNeighborhood],
      );
      expect(clusters, isEmpty);
      expect(
        mapHomeCenter(
          neighborhoods: const [sampleNeighborhood],
          clusters: clusters,
          ownNeighborhoodId: 'n1',
        ),
        isNull,
      );
    });

    test('home center prefers the viewer neighborhood centroid', () {
      final center = mapHomeCenter(
        neighborhoods: const [_midan, _mezzeh],
        clusters: const [],
        ownNeighborhoodId: 'n2',
      );
      expect(center!.latitude, 33.5040);
      expect(center.longitude, 36.2500);
    });
  });

  test('tile layers are disabled under flutter test (offline CI)', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    expect(container.read(mapTileLayersProvider), isEmpty);
    expect(mapUserAgentPackageName, 'com.example.haretna_mobile');
  });

  Future<GoRouter> pumpMap(
    WidgetTester tester,
    FakePostsRepository posts,
  ) async {
    useTallSurface(tester);
    final router = GoRouter(
      initialLocation: '/map',
      routes: [
        GoRoute(path: '/map', builder: (_, __) => const MapScreen()),
        GoRoute(
          path: '/posts/:id',
          builder: (_, state) => Scaffold(
            body: Text('detail:${state.pathParameters['id']}'),
          ),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authOverride(),
          postsOverride(posts),
          neighborhoodsOverride(posts),
          mapTileLayersProvider.overrideWithValue(const []),
        ],
        child: MaterialApp.router(
          theme: AppTheme.lightTheme,
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();
    return router;
  }

  testWidgets('without canonical centroids the map falls back to a list',
      (tester) async {
    final posts = FakePostsRepository();
    await pumpMap(tester, posts);

    expect(find.text('استكشاف الأحياء'), findsOneWidget);
    expect(find.byType(FlutterMap), findsNothing);
    expect(find.byKey(const Key('map_list_fallback')), findsOneWidget);
    expect(find.textContaining('لا يطلب التطبيق GPS'), findsOneWidget);
    expect(find.textContaining('لا يعرض موقعك'), findsOneWidget);
    expect(find.text(samplePost.title), findsOneWidget);
    expect(find.textContaining('دمشق'), findsNothing);
    expect(posts.createCount, 0);
  });

  testWidgets('helper text is fully visible below the app bar', (tester) async {
    await pumpMap(tester, _mappedRepository());
    final appBar = tester.getRect(find.byType(AppBar));
    final helper = tester.getRect(find.byKey(const Key('map_helper_text')));
    expect(helper.top, greaterThanOrEqualTo(appBar.bottom));
  });

  testWidgets('draws one marker per neighborhood with request counts',
      (tester) async {
    await pumpMap(tester, _mappedRepository());

    expect(find.byType(FlutterMap), findsOneWidget);
    expect(find.byKey(const Key('map_marker_n1')), findsOneWidget);
    expect(find.byKey(const Key('map_marker_n2')), findsOneWidget);
    expect(
      find.descendant(
        of: find.byKey(const Key('map_marker_n1')),
        matching: find.text('2'),
      ),
      findsOneWidget,
    );
    // anonymousPost has no neighborhood: counted but never placed.
    expect(find.text('3 طلب على الخريطة • 1 بلا حي محدد'), findsOneWidget);
    expect(find.byKey(const Key('map_recenter')), findsOneWidget);
  });

  testWidgets('tapping a marker opens a preview whose CTA pushes the post',
      (tester) async {
    final router = await pumpMap(tester, _mappedRepository());

    await tester.tap(find.byKey(const Key('map_marker_n1')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('map_preview_card')), findsOneWidget);
    expect(find.text(samplePost.title), findsOneWidget);
    expect(find.text('1 / 2'), findsOneWidget);

    await tester.tap(find.byKey(const Key('map_preview_next')));
    await tester.pumpAndSettle();
    // Anonymous request: structured summary only, never a requester name.
    expect(find.text(_anonymousInN1.structuredSummary), findsOneWidget);
    expect(find.textContaining('جار'), findsNothing);

    await tester.tap(find.byKey(const Key('map_preview_open')));
    await tester.pumpAndSettle();
    expect(find.text('detail:p4'), findsOneWidget);

    // Pushed, so the map stays underneath and Back returns to it.
    router.pop();
    await tester.pumpAndSettle();
    expect(find.byType(MapScreen), findsOneWidget);
  });

  testWidgets('recenter works after panning', (tester) async {
    await pumpMap(tester, _mappedRepository());
    await tester.drag(find.byType(FlutterMap), const Offset(300, 200));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('map_recenter')));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('map respects the feed filters', (tester) async {
    await pumpMap(tester, _mappedRepository());

    await tester.tap(
      find.descendant(
        of: find.byKey(const Key('band_chips')),
        matching: find.text('قريب'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('map_marker_n1')), findsNothing);
    expect(find.byKey(const Key('map_marker_n2')), findsOneWidget);

    await tester.tap(
      find.descendant(
        of: find.byKey(const Key('band_chips')),
        matching: find.text('بعيد'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('map_marker_n2')), findsNothing);
    expect(find.byKey(const Key('map_empty_card')), findsOneWidget);

    await tester.tap(
      find.descendant(
        of: find.byKey(const Key('map_empty_card')),
        matching: find.text('مسح الفلاتر'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('map_marker_n1')), findsOneWidget);
    expect(find.byKey(const Key('map_marker_n2')), findsOneWidget);
  });
}
