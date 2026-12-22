import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/posts/data/datasources/posts_remote_data_source.dart';
import 'package:haretna_mobile/features/posts/data/models/post_model.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/domain/entities/category_filter.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/controllers/posts_controller.dart';
import 'package:haretna_mobile/features/posts/presentation/screens/post_detail_screen.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/post_card.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

Post _mine(String id, String title, PostAvailability? availability,
    {String category = 'TOOLS'}) {
  return Post(
    id: id,
    title: title,
    description: '',
    category: category,
    urgent: false,
    location: '',
    isAnonymous: false,
    user: const PostAuthor(id: 'u1', name: 'أنا'),
    viewerIsOwner: true,
    availability: availability,
  );
}

final _myPosts = [
  _mine('m-open', 'طلبي المفتوح', PostAvailability.open),
  _mine('m-matched', 'طلبي المطابق', PostAvailability.matched),
  _mine('m-closed', 'طلبي المغلق', PostAvailability.closed, category: 'FOOD'),
  _mine('m-done', 'طلبي المكتمل', PostAvailability.fulfilled),
];

Future<void> _settle() =>
    Future<void>.delayed(const Duration(milliseconds: 50));

void main() {
  setUpAll(configureTestFonts);

  group('availability parsing', () {
    test('known, unknown and missing values', () {
      Map<String, dynamic> row(Object? availability) => {
            ...backendPost(id: 'x', title: 't', category: 'TOOLS'),
            if (availability != null) 'availability': availability,
          };
      expect(
          PostModel.fromJson(row('OPEN')).availability, PostAvailability.open);
      expect(PostModel.fromJson(row('MATCHED')).availability,
          PostAvailability.matched);
      expect(PostModel.fromJson(row('CLOSED_UNFULFILLED')).availability,
          PostAvailability.closed);
      expect(PostModel.fromJson(row('CLOSED')).availability,
          PostAvailability.closed);
      expect(PostModel.fromJson(row('FULFILLED')).availability,
          PostAvailability.fulfilled);
      expect(PostModel.fromJson(row('ARCHIVED_SOMEDAY')).availability,
          PostAvailability.unknown);
      expect(PostModel.fromJson(row(42)).availability, isNull);
      expect(PostModel.fromJson(row(null)).availability, isNull);
    });
  });

  group('scope on the wire', () {
    test('public feed sends no scope; mine sends scope=mine', () async {
      final adapter = JsonAdapter((_) => (status: 200, body: <Object>[]));
      final repository =
          PostsRepositoryImpl(PostsRemoteDataSource(jsonDio(adapter)));

      await repository.getPosts(offset: 0, search: 'x', category: 'FOOD');
      await repository.getPosts(
        offset: 20,
        limit: 20,
        search: 'x',
        category: 'FOOD',
        scope: FeedScope.mine,
      );

      final public = adapter.requests[0].queryParameters;
      final mine = adapter.requests[1].queryParameters;
      expect(public.containsKey('scope'), isFalse);
      expect(mine['scope'], 'mine');
      // Same limit/offset/category/search params in both modes.
      expect(mine['offset'], 20);
      expect(mine['limit'], 20);
      expect(mine['search'], 'x');
      expect(mine['category'], 'FOOD');
    });
  });

  group('PostsController scope', () {
    test('switches between public feed and mine via the repository', () async {
      final posts = FakePostsRepository(myPosts: _myPosts);
      final controller = PostsController(posts);
      addTearDown(controller.dispose);
      await _settle();
      expect(posts.getPostsCalls.single.scope, FeedScope.all);
      expect(controller.state.posts.map((p) => p.id), ['p1', 'p2']);

      controller.setScope(FeedScope.mine);
      await _settle();
      expect(posts.getPostsCalls.last.scope, FeedScope.mine);
      expect(controller.state.isMine, isTrue);
      expect(controller.state.posts.map((p) => p.id),
          ['m-open', 'm-matched', 'm-closed', 'm-done']);

      // Search is sent to the server in mine mode; category stays client-side.
      controller.search('المغلق');
      await _settle();
      expect(posts.getPostsCalls.last.scope, FeedScope.mine);
      expect(posts.getPostsCalls.last.search, 'المغلق');
      expect(controller.state.visiblePosts.map((p) => p.id), ['m-closed']);
      controller.search('');
      await _settle();
      controller.setCategory(CategoryFilter.food);
      expect(controller.state.visiblePosts.map((p) => p.id), ['m-closed']);

      // 'مسح الفلاتر' returns to the public feed.
      controller.resetFilters();
      await _settle();
      expect(controller.state.isMine, isFalse);
      expect(controller.state.selectedCategory, isNull);
      expect(posts.getPostsCalls.last.scope, FeedScope.all);
      expect(controller.state.posts.map((p) => p.id), ['p1', 'p2']);
    });

    test('client enforces each list contract against an older API', () async {
      // An API that ignores scope=mine and still lists the owner's matched
      // request in the public feed.
      final legacy = [
        samplePost,
        _mine('m-matched', 'طلبي المطابق', PostAvailability.matched),
        _mine('m-open', 'طلبي المفتوح', PostAvailability.open),
      ];
      final posts = FakePostsRepository(posts: legacy, myPosts: legacy);
      final controller = PostsController(posts);
      addTearDown(controller.dispose);
      await _settle();
      // Public feed: only other neighbors' open (or state-less) requests.
      expect(controller.state.posts.map((p) => p.id), ['p1']);

      controller.setScope(FeedScope.mine);
      await _settle();
      // Mine: only rows the server says the viewer owns, in every state.
      expect(controller.state.posts.map((p) => p.id), ['m-matched', 'm-open']);
    });

    test('entering mine clears neighborhood and distance filters', () async {
      final posts = FakePostsRepository(myPosts: _myPosts);
      final controller = PostsController(posts);
      addTearDown(controller.dispose);
      await _settle();
      controller.setNeighborhood('n1');
      controller.setBand(DistanceBand.far);
      controller.setScope(FeedScope.mine);
      await _settle();
      expect(controller.state.selectedNeighborhoodId, isNull);
      expect(controller.state.selectedBand, isNull);
      expect(controller.state.visiblePosts, hasLength(4));
    });
  });

  group('Home toggle', () {
    Future<(ProviderContainer, FakePostsRepository)> pumpHome(
      WidgetTester tester, {
      List<Post>? myPosts,
    }) async {
      useTallSurface(tester);
      final posts = FakePostsRepository(myPosts: myPosts ?? _myPosts);
      final swaps = FakeSwapsRepository();
      final container = ProviderContainer(overrides: [
        authOverride(),
        postsRepositoryProvider.overrideWithValue(posts),
        swapsRepositoryProvider.overrideWithValue(swaps),
        notificationsRepositoryProvider
            .overrideWithValue(FakeNotificationsRepository()),
        mapTileLayersProvider.overrideWithValue(const []),
      ]);
      addTearDown(container.dispose);
      await pumpRouterApp(tester, container);
      return (container, posts);
    }

    testWidgets('mine shows availability pills and opens detail',
        (tester) async {
      final (container, posts) = await pumpHome(tester);
      expect(find.text('كل الطلبات'), findsOneWidget);
      expect(find.text('طلباتي'), findsOneWidget);
      expect(find.text(samplePost.title), findsOneWidget);
      expect(find.byType(AvailabilityPill), findsNothing);

      await tester.tap(find.byKey(const Key('feed_scope_mine')));
      await tester.pumpAndSettle();

      expect(posts.getPostsCalls.last.scope, FeedScope.mine);
      expect(find.text(samplePost.title), findsNothing);
      for (final label in const ['مفتوح', 'تمت المطابقة', 'مغلق', 'مكتمل']) {
        expect(find.text(label), findsOneWidget, reason: label);
      }
      // Distance/neighborhood filters are hidden; category chips remain.
      expect(find.byKey(const Key('band_chips')), findsNothing);
      expect(find.byKey(const Key('home_neighborhood')), findsNothing);
      expect(find.byKey(const Key('category_chips')), findsOneWidget);

      await tester.tap(find.text('طلبي المطابق'));
      await tester.pumpAndSettle();
      expect(find.byType(PostDetailScreen), findsOneWidget);
      expect(find.text('طلبي المطابق'), findsWidgets);
      expect(container.read(postsControllerProvider).isMine, isTrue);
    });

    testWidgets('reset filters goes back to the public feed', (tester) async {
      final (container, posts) = await pumpHome(tester);
      await tester.tap(find.byKey(const Key('feed_scope_mine')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reset_filters')), findsOneWidget);

      await tester.tap(find.byKey(const Key('reset_filters')));
      await tester.pumpAndSettle();
      expect(container.read(postsControllerProvider).isMine, isFalse);
      expect(posts.getPostsCalls.last.scope, FeedScope.all);
      expect(find.text(samplePost.title), findsOneWidget);
      expect(find.byKey(const Key('band_chips')), findsOneWidget);
      expect(find.byType(PostCard), findsNWidgets(2));
    });

    testWidgets('mine empty state offers to add a request', (tester) async {
      await pumpHome(tester, myPosts: const []);
      await tester.tap(find.byKey(const Key('feed_scope_mine')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('mine_empty')), findsOneWidget);
      expect(find.text('لم تنشر أي طلب بعد.'), findsOneWidget);
      await tester.tap(find.byKey(const Key('mine_empty_add')));
      await tester.pumpAndSettle();
      expect(find.text('طلب مساعدة جديد'), findsOneWidget);
    });
  });
}
