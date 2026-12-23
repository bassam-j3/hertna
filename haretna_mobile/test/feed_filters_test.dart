import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/posts/data/datasources/posts_remote_data_source.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/domain/entities/category_filter.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/controllers/posts_controller.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/post_card.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

/// Live-data spellings observed for the same categories.
final List<Map<String, dynamic>> _feed = [
  backendPost(id: 'a', title: 'خبز للعائلة', category: 'طعام'),
  backendAnonymousPost(id: 'b', categoryCode: 'FOOD', distanceBand: 'NEARBY'),
  backendPost(id: 'c', title: 'مثقب كهربائي', category: 'tools'),
  backendPost(
    id: 'd',
    title: 'مفك براغي',
    category: 'أدوات',
    neighborhoodId: 'n2',
    neighborhoodName: 'المزة',
    distanceBand: 'FAR',
  ),
  backendPost(
    id: 'e',
    title: 'جهاز قياس ضغط',
    category: 'طبية',
    neighborhoodId: 'n2',
    neighborhoodName: 'المزة',
    distanceBand: 'NEARBY',
  ),
  backendPost(id: 'f', title: 'إصلاح حنفية', category: 'صيانة'),
];

({PostsController controller, JsonAdapter adapter}) _controller({
  List<Map<String, dynamic>>? Function(RequestOptions)? pages,
  String? origin = 'n1',
}) {
  final adapter = JsonAdapter((options) {
    final custom = pages?.call(options);
    if (custom != null) return (status: 200, body: custom);
    final search = options.queryParameters['search'] as String?;
    final rows = search == null
        ? _feed
        : _feed
            .where((row) => (row['title'] as String).contains(search))
            .toList();
    final offset = options.queryParameters['offset'] as int? ?? 0;
    return (status: 200, body: offset == 0 ? rows : <Object>[]);
  });
  final repository =
      PostsRepositoryImpl(PostsRemoteDataSource(jsonDio(adapter)));
  final controller = PostsController(repository, originNeighborhoodId: origin);
  return (controller: controller, adapter: adapter);
}

Future<void> _settle() =>
    // Long enough for the first, cold request on a busy machine.
    Future<void>.delayed(const Duration(milliseconds: 500));

List<String> _ids(PostsController controller) =>
    controller.state.visiblePosts.map((post) => post.id).toList();

void main() {
  group('CategoryFilter', () {
    test('normalises every live spelling to one canonical option', () {
      expect(CategoryFilter.fromRaw('طعام'), CategoryFilter.food);
      expect(CategoryFilter.fromRaw('FOOD'), CategoryFilter.food);
      expect(CategoryFilter.fromRaw('tools'), CategoryFilter.tools);
      expect(CategoryFilter.fromRaw(' أدوات '), CategoryFilter.tools);
      expect(CategoryFilter.fromRaw('طبية'), CategoryFilter.medical);
      expect(CategoryFilter.fromRaw('طبي'), CategoryFilter.medical);
      expect(CategoryFilter.fromRaw('صيانة'), CategoryFilter.maintenance);
      expect(CategoryFilter.fromRaw('HOUSEHOLD'), CategoryFilter.household);
      expect(CategoryFilter.fromRaw(''), isNull);
      expect(CategoryFilter.fromRaw('شيء آخر تماماً'), isNull);
    });

    test('covers every backend controlled category code', () {
      for (final need in NeedCategory.values) {
        expect(CategoryFilter.fromRaw(need.code), isNotNull, reason: need.code);
      }
    });
  });

  group('PostsController against backend-shaped JSON', () {
    test('first page sends search/origin server-side, never category',
        () async {
      final harness = _controller();
      addTearDown(harness.controller.dispose);
      await _settle();

      final first = harness.adapter.requests.single;
      expect(first.path, '/posts');
      expect(first.queryParameters['type'], 'REQUEST');
      expect(first.queryParameters['originNeighborhoodId'], 'n1');
      expect(first.queryParameters.containsKey('category'), isFalse);
      expect(first.queryParameters.containsKey('search'), isFalse);
      expect(_ids(harness.controller), ['a', 'b', 'c', 'd', 'e', 'f']);
    });

    test('category filter matches every spelling of the category', () async {
      final harness = _controller();
      addTearDown(harness.controller.dispose);
      await _settle();

      harness.controller.setCategory(CategoryFilter.food);
      expect(_ids(harness.controller), ['a', 'b']);

      harness.controller.setCategory(CategoryFilter.tools);
      expect(_ids(harness.controller), ['c', 'd']);

      harness.controller.setCategory(CategoryFilter.medical);
      expect(_ids(harness.controller), ['e']);

      harness.controller.setCategory(CategoryFilter.maintenance);
      expect(_ids(harness.controller), ['f']);
    });

    test('neighborhood filter keeps only posts of that neighborhood', () async {
      final harness = _controller();
      addTearDown(harness.controller.dispose);
      await _settle();

      harness.controller.setNeighborhood('n2');
      expect(_ids(harness.controller), ['d', 'e']);
    });

    test('distance band filter uses the server-computed band', () async {
      final harness = _controller();
      addTearDown(harness.controller.dispose);
      await _settle();

      harness.controller.setBand(DistanceBand.nearby);
      expect(_ids(harness.controller), ['b', 'e']);
      harness.controller.setBand(DistanceBand.far);
      expect(_ids(harness.controller), ['d']);
    });

    test('filters combine', () async {
      final harness = _controller();
      addTearDown(harness.controller.dispose);
      await _settle();

      harness.controller.setCategory(CategoryFilter.tools);
      harness.controller.setNeighborhood('n2');
      expect(_ids(harness.controller), ['d']);
    });

    test('search is sent to the server and reset clears every filter',
        () async {
      final harness = _controller();
      addTearDown(harness.controller.dispose);
      await _settle();

      harness.controller.search('  مفك ');
      await _settle();
      expect(harness.adapter.requests.last.queryParameters['search'], 'مفك');
      expect(_ids(harness.controller), ['d']);

      harness.controller.setCategory(CategoryFilter.tools);
      harness.controller.setBand(DistanceBand.far);
      expect(harness.controller.state.hasActiveFilters, isTrue);

      harness.controller.resetFilters();
      await _settle();
      final state = harness.controller.state;
      expect(state.hasActiveFilters, isFalse);
      expect(state.selectedCategory, isNull);
      expect(state.selectedNeighborhoodId, isNull);
      expect(state.selectedBand, isNull);
      expect(state.searchQuery, '');
      expect(
        harness.adapter.requests.last.queryParameters.containsKey('search'),
        isFalse,
      );
      expect(_ids(harness.controller), ['a', 'b', 'c', 'd', 'e', 'f']);
    });

    test('a selective filter fetches further pages to find matches', () async {
      final firstPage = [
        for (var i = 0; i < 20; i++)
          backendPost(id: 'x$i', title: 'طلب $i', category: 'طعام'),
      ];
      final secondPage = [
        backendPost(id: 'm1', title: 'كرسي متحرك', category: 'طبي'),
      ];
      final harness = _controller(
        pages: (options) =>
            (options.queryParameters['offset'] as int? ?? 0) == 0
                ? firstPage
                : secondPage,
      );
      addTearDown(harness.controller.dispose);
      await _settle();
      expect(harness.adapter.requests, hasLength(1));

      harness.controller.setCategory(CategoryFilter.medical);
      await _settle();
      expect(harness.adapter.requests, hasLength(2));
      expect(harness.adapter.requests.last.queryParameters['offset'], 20);
      expect(_ids(harness.controller), ['m1']);
    });
  });

  group('Home filters UI', () {
    Finder chip(String strip, String label) => find.descendant(
          of: find.byKey(Key(strip)),
          matching: find.text(label),
        );

    Future<FakePostsRepository> pumpHome(WidgetTester tester) async {
      useTallSurface(tester);
      final posts = FakePostsRepository(
        posts: const [
          samplePost,
          anonymousPost,
          Post(
            id: 'p3',
            title: 'وجبة ساخنة',
            description: '',
            category: 'طعام',
            urgent: false,
            location: '',
            isAnonymous: false,
            distanceBand: DistanceBand.far,
            neighborhood: PublicNeighborhood(
              id: 'n2',
              city: 'مدينة',
              name: 'حي آخر',
              slug: 'other',
            ),
          ),
        ],
      );
      await tester.pumpWidget(
        testApp(
          child: const HomeScreen(),
          overrides: [
            authOverride(),
            postsOverride(posts),
            neighborhoodsOverride(posts),
          ],
        ),
      );
      await tester.pumpAndSettle();
      return posts;
    }

    testWidgets('every backend category has an Arabic chip', (tester) async {
      await pumpHome(tester);
      for (final category in CategoryFilter.values) {
        expect(chip('category_chips', category.label), findsOneWidget,
            reason: category.code);
      }
      expect(chip('category_chips', 'الكل'), findsOneWidget);
      expect(chip('band_chips', 'كل المسافات'), findsOneWidget);
      for (final band in DistanceBand.values) {
        expect(chip('band_chips', band.label), findsOneWidget);
      }
    });

    testWidgets('category chip filters and مسح الفلاتر resets', (tester) async {
      await pumpHome(tester);
      expect(find.byType(PostCard), findsNWidgets(3));
      expect(find.text('مسح الفلاتر'), findsNothing);

      await tester.tap(chip('category_chips', CategoryFilter.food.label));
      await tester.pumpAndSettle();
      // FOOD covers the Arabic-labelled post and the anonymous FOOD code.
      expect(find.byType(PostCard), findsNWidgets(2));
      expect(find.text(samplePost.title), findsNothing);
      expect(find.text('مسح الفلاتر'), findsOneWidget);

      await tester.tap(chip('band_chips', 'بعيد'));
      await tester.pumpAndSettle();
      expect(find.byType(PostCard), findsOneWidget);
      expect(find.text('وجبة ساخنة'), findsOneWidget);

      await tester.tap(find.byKey(const Key('reset_filters')));
      await tester.pumpAndSettle();
      expect(find.byType(PostCard), findsNWidgets(3));
      expect(find.text('مسح الفلاتر'), findsNothing);
    });

    testWidgets('search field submits to the server query', (tester) async {
      await pumpHome(tester);
      await tester.enterText(find.byKey(const Key('home_search')), 'كراسي');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();

      expect(find.byType(PostCard), findsOneWidget);
      expect(find.text(samplePost.title), findsOneWidget);

      await tester.tap(find.byKey(const Key('reset_filters')));
      await tester.pumpAndSettle();
      expect(find.byType(PostCard), findsNWidgets(3));
      final field =
          tester.widget<TextField>(find.byKey(const Key('home_search')));
      expect(field.controller!.text, isEmpty);
    });

    testWidgets('first post card is laid out below the filter bar',
        (tester) async {
      await pumpHome(tester);
      final filters = tester.getRect(find.byKey(const Key('home_filters')));
      final firstCard = tester.getRect(find.byType(PostCard).first);
      expect(firstCard.top, greaterThanOrEqualTo(filters.bottom));
      // Chip strips are not shorter than their chips.
      for (final key in const ['category_chips', 'band_chips']) {
        final strip = tester.getRect(find.byKey(Key(key)));
        final chip = tester.getRect(
          find
              .descendant(
                of: find.byKey(Key(key)),
                matching: find.byType(ChoiceChip),
              )
              .first,
        );
        expect(chip.top, greaterThanOrEqualTo(strip.top), reason: key);
        expect(chip.bottom, lessThanOrEqualTo(strip.bottom), reason: key);
      }
    });
  });
}
