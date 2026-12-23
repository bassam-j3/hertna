import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/features/auth/domain/entities/user.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/map/presentation/screens/map_screen.dart';
import 'package:haretna_mobile/features/posts/domain/entities/neighborhood.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/controllers/posts_controller.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/feed_filters_bar.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

/// As many as the reference list: four cities, 29 neighborhoods each. n1 is
/// the signed-in user's own.
final _hoods = [
  for (final (c, city) in ['دمشق', 'حمص', 'حلب', 'حماة'].indexed)
    for (var i = 1; i <= 29; i++)
      Neighborhood(
        id: 'n${c * 29 + i}',
        city: city,
        name: '$city حي $i',
        slug: 'hood-$c-$i',
        centroidLat: 33.0 + c,
        centroidLng: 36.0 + i / 100,
      ),
];
final _own = _hoods.first;
final _far = _hoods.last;

Post _post(String id, Neighborhood hood) => Post(
      id: id,
      title: 'طلب $id',
      description: '',
      category: 'TOOLS',
      urgent: false,
      location: '',
      isAnonymous: false,
      createdAt: null,
      user: const PostAuthor(id: 'u2', name: 'جار'),
      neighborhood: PublicNeighborhood(
        id: hood.id,
        city: hood.city,
        name: hood.name,
        slug: hood.slug,
      ),
      distanceBand: DistanceBand.far,
    );

class _Posts extends FakePostsRepository {
  _Posts() : super(posts: [_post('A', _own), _post('B', _far)]);

  bool failing = false;
  int reads = 0;

  @override
  Future<List<Neighborhood>> getNeighborhoods() async {
    reads++;
    if (failing) throw const NetworkFailure('تعذر الاتصال');
    return _hoods;
  }
}

Future<void> _pump(WidgetTester tester, Widget child, _Posts posts) async {
  await tester.pumpWidget(
    testApp(
      child: Directionality(textDirection: TextDirection.rtl, child: child),
      overrides: [
        authOverride(
          state: authenticatedState(
            user: User(
              id: 'u1',
              name: 'جار',
              neighborhood: _own.name,
              neighborhoodId: _own.id,
            ),
          ),
        ),
        postsControllerProvider.overrideWith(
          (ref) => PostsController(posts, originNeighborhoodId: _own.id),
        ),
        neighborhoodsProvider.overrideWith((ref) => posts.getNeighborhoods()),
        mapTileLayersProvider.overrideWithValue(const []),
      ],
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _choose(WidgetTester tester, Neighborhood hood) async {
  await tester.enterText(
    find.byKey(const Key('neighborhood_search')),
    hood.name,
  );
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(Key('neighborhood_option_${hood.id}')));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(configureTestFonts);

  final pill = find.byKey(const Key('home_neighborhood_pill'));
  Finder inPill(String text) =>
      find.descendant(of: pill, matching: find.text(text));

  testWidgets('the header pill moves the feed and its distances, and back',
      (tester) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final posts = _Posts();
    await _pump(tester, const HomeScreen(), posts);
    expect(inPill(_own.name), findsOneWidget);
    expect(posts.origins.last, _own.id);
    final container = ProviderScope.containerOf(
      tester.element(find.byType(HomeScreen)),
    );
    List<String> shown() => [
          for (final post
              in container.read(postsControllerProvider).visiblePosts)
            post.id,
        ];
    expect(shown(), ['A', 'B']);

    await tester.tap(pill);
    await tester.pumpAndSettle();
    await _choose(tester, _far);
    expect(inPill(_far.name), findsOneWidget);
    expect(posts.origins.last, _far.id);
    expect(shown(), ['B']);

    await tester.tap(pill);
    await tester.pumpAndSettle();
    expect(find.text(allNeighborhoodsLabel), findsWidgets);
    await tester.tap(find.byKey(const Key('neighborhood_option_all')));
    await tester.pumpAndSettle();
    expect(inPill(_own.name), findsOneWidget);
    expect(posts.origins.last, _own.id);
    expect(shown(), ['A', 'B']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('every enabled neighborhood can be reached in the picker',
      (tester) async {
    useTallSurface(tester);
    await _pump(tester, const HomeScreen(), _Posts());
    await tester.tap(pill);
    await tester.pumpAndSettle();
    final list = find.descendant(
      of: find.byType(BottomSheet),
      matching: find.byType(ListView),
    );
    final seen = <String>{};
    for (var page = 0; page < 10; page++) {
      for (final hood in _hoods) {
        final option = find.byKey(Key('neighborhood_option_${hood.id}'));
        if (option.evaluate().isNotEmpty) {
          seen.add(hood.id);
        }
      }
      await tester.drag(list, const Offset(0, -1200));
      await tester.pumpAndSettle();
    }
    expect(seen, hasLength(116));
    expect(_hoods, hasLength(116));
  });

  testWidgets('a list that failed once loads when the picker opens',
      (tester) async {
    useTallSurface(tester);
    final posts = _Posts()..failing = true;
    await _pump(tester, const HomeScreen(), posts);
    await tester.tap(pill);
    await tester.pumpAndSettle();
    expect(find.text('لا يوجد حي بهذا الاسم.'), findsNothing);
    final retry = find.byKey(const Key('neighborhood_retry'));
    expect(retry, findsOneWidget);

    posts.failing = false;
    await tester.tap(retry);
    await tester.pumpAndSettle();
    await _choose(tester, _far);
    expect(inPill(_far.name), findsOneWidget);
    expect(posts.reads, 3);

    // A later failure keeps the names already loaded.
    posts.failing = true;
    await tester.tap(pill);
    await tester.pumpAndSettle();
    expect(retry, findsNothing);
    await _choose(tester, _own);
    expect(inPill(_own.name), findsOneWidget);
  });

  testWidgets('the map moves to the neighborhood that is chosen',
      (tester) async {
    useTallSurface(tester);
    await _pump(tester, const MapScreen(), _Posts());
    double latitude() => tester
        .widget<FlutterMap>(find.byType(FlutterMap))
        .mapController!
        .camera
        .center
        .latitude;
    expect(latitude(), closeTo(_own.centroidLat!, 0.01));
    await tester.tap(find.byKey(const Key('map_neighborhood')));
    await tester.pumpAndSettle();
    await _choose(tester, _far);
    expect(latitude(), closeTo(_far.centroidLat!, 0.01));
  });
}
