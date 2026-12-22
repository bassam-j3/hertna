import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:haretna_mobile/features/posts/data/models/post_model.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/screens/post_detail_screen.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/post_card.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  Future<void> pumpDetail(WidgetTester tester, String postId,
      {List<Post>? posts}) async {
    useTallSurface(tester);
    await tester.pumpWidget(
      testApp(
        child: PostDetailScreen(postId: postId),
        overrides: [
          authOverride(),
          postsRepositoryProvider
              .overrideWithValue(FakePostsRepository(posts: posts)),
          swapsRepositoryProvider.overrideWithValue(FakeSwapsRepository()),
        ],
      ),
    );
    await tester.pumpAndSettle();
  }

  // Product rule changed: helpers may apply to anonymous requests through the
  // normal endpoint while the requester stays anonymous.
  testWidgets('anonymous request offers Apply with an identity-hidden note',
      (tester) async {
    await pumpDetail(tester, anonymousPost.id);

    expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
    final button = tester.widget<FilledButton>(find.byType(FilledButton));
    expect(button.onPressed, isNotNull);
    expect(find.byKey(const Key('anonymous_apply_blocked')), findsNothing);
    expect(find.byKey(const Key('anonymous_apply_note')), findsOneWidget);
    expect(find.textContaining('تبقى هوية صاحب الطلب مخفية'), findsOneWidget);
    expect(find.textContaining('لا يمكن التقدّم للمساعدة'), findsNothing);
  });

  testWidgets('anonymous request never renders a requester identity',
      (tester) async {
    useTallSurface(tester);
    // Even if a payload unexpectedly carried a user, it is dropped.
    final leaky = PostModel.fromJson({
      'id': 'p9',
      'title': 'طلب مساعدة',
      'description': '',
      'category': 'FOOD',
      'urgent': false,
      'location': '',
      'isAnonymous': true,
      'anonymousCategoryCode': 'FOOD',
      'anonymousNeedCode': 'ITEM',
      'anonymousQuantity': 1,
      'user': {'id': 'owner', 'name': 'اسم حقيقي سري'},
      'distanceBand': 'NEARBY',
    });
    expect(leaky.user, isNull);
    await tester.pumpWidget(
      testApp(
        child: const PostDetailScreen(postId: 'p9'),
        overrides: [
          authOverride(),
          postsRepositoryProvider
              .overrideWithValue(FakePostsRepository(posts: [leaky])),
          swapsRepositoryProvider.overrideWithValue(FakeSwapsRepository()),
        ],
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('اسم حقيقي سري'), findsNothing);
    expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
  });

  testWidgets('applying to an anonymous request uses the normal endpoint',
      (tester) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository();
    final router = GoRouter(
      initialLocation: '/posts/${anonymousPost.id}',
      routes: [
        GoRoute(
          path: '/posts/:id',
          builder: (_, state) =>
              PostDetailScreen(postId: state.pathParameters['id']!),
        ),
        GoRoute(
          path: '/exchanges/:id',
          builder: (_, state) =>
              Scaffold(body: Text('exchange:${state.pathParameters['id']}')),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authOverride(),
          postsRepositoryProvider.overrideWithValue(FakePostsRepository()),
          swapsRepositoryProvider.overrideWithValue(swaps),
        ],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('تقديم عرض مساعدة'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('تقديم العرض'));
    await tester.pumpAndSettle();

    expect(swaps.appliedPostIds, [anonymousPost.id]);
    expect(find.text('exchange:${sampleSwap.id}'), findsOneWidget);
  });

  testWidgets('back button is present on the detail app bar', (tester) async {
    await pumpDetail(tester, samplePost.id);
    expect(find.byKey(const Key('app_back_button')), findsOneWidget);
  });

  test('viewerIsOwner is parsed and defaults to false when absent', () {
    final base = {
      'id': 'p10',
      'title': '',
      'description': '',
      'category': '',
      'urgent': false,
      'location': '',
      'isAnonymous': true,
    };
    expect(PostModel.fromJson(base).viewerIsOwner, isFalse);
    expect(
      PostModel.fromJson({...base, 'viewerIsOwner': true}).viewerIsOwner,
      isTrue,
    );
    expect(
      PostModel.fromJson({...base, 'viewerIsOwner': 'true'}).viewerIsOwner,
      isFalse,
    );
  });

  test('isPostOwner: server flag OR named-author id match', () {
    expect(isPostOwner(samplePost, 'u2'), isTrue);
    expect(isPostOwner(samplePost, 'u1'), isFalse);
    expect(isPostOwner(samplePost, null), isFalse);
    expect(isPostOwner(anonymousPost, 'u1'), isFalse);
    const flagged = Post(
      id: 'x',
      title: '',
      description: '',
      category: '',
      urgent: false,
      location: '',
      isAnonymous: true,
      viewerIsOwner: true,
    );
    expect(isPostOwner(flagged, null), isTrue);
  });

  testWidgets('owner of an anonymous request sees owner actions, not Apply',
      (tester) async {
    useTallSurface(tester);
    // Anonymous: no user object, so only the server flag marks ownership.
    final mine = PostModel.fromJson({
      'id': 'p11',
      'title': '',
      'description': '',
      'category': '',
      'urgent': false,
      'location': '',
      'isAnonymous': true,
      'anonymousCategoryCode': 'MEDICAL',
      'anonymousNeedCode': 'DELIVERY',
      'anonymousQuantity': 2,
      'distanceBand': 'SAME_NEIGHBORHOOD',
      'viewerIsOwner': true,
    });
    expect(mine.user, isNull);
    await tester.pumpWidget(
      testApp(
        child: const PostDetailScreen(postId: 'p11'),
        overrides: [
          authOverride(),
          postsRepositoryProvider
              .overrideWithValue(FakePostsRepository(posts: [mine])),
          swapsRepositoryProvider.overrideWithValue(FakeSwapsRepository()),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('تقديم عرض مساعدة'), findsNothing);
    expect(find.byType(FilledButton), findsNothing);
    expect(find.byKey(const Key('anonymous_apply_note')), findsNothing);
    expect(find.byKey(const Key('owner_note')), findsOneWidget);
    expect(find.textContaining('هذا طلبك أنت'), findsOneWidget);
  });

  testWidgets('anonymous request without the owner flag still offers Apply',
      (tester) async {
    useTallSurface(tester);
    final theirs = PostModel.fromJson({
      'id': 'p12',
      'title': '',
      'description': '',
      'category': '',
      'urgent': false,
      'location': '',
      'isAnonymous': true,
      'anonymousCategoryCode': 'FOOD',
      'anonymousNeedCode': 'ITEM',
      'anonymousQuantity': 1,
      'viewerIsOwner': false,
    });
    await tester.pumpWidget(
      testApp(
        child: const PostDetailScreen(postId: 'p12'),
        overrides: [
          authOverride(),
          postsRepositoryProvider
              .overrideWithValue(FakePostsRepository(posts: [theirs])),
          swapsRepositoryProvider.overrideWithValue(FakeSwapsRepository()),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
    expect(find.byKey(const Key('owner_note')), findsNothing);
    expect(find.byKey(const Key('anonymous_apply_note')), findsOneWidget);
  });

  testWidgets('named request from a neighbour offers Apply', (tester) async {
    await pumpDetail(tester, samplePost.id);

    expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
    expect(find.byKey(const Key('anonymous_apply_blocked')), findsNothing);
  });

  final authoredAnonymous = PostModel.fromJson({
    'id': 'p-free',
    'title': 'حليب أطفال',
    'description': 'لرضيع عمره ستة أشهر',
    'category': 'طعام',
    'urgent': false,
    'location': '',
    'isAnonymous': true,
    'user': {'id': 'secret', 'name': 'اسم سري'},
  });

  testWidgets('anonymous card shows its own title and description, no author',
      (tester) async {
    final post = authoredAnonymous;
    expect(post.user, isNull);
    expect(post.categoryLabel, 'طعام');

    await tester.pumpWidget(testApp(
      overrides: [authOverride(state: authenticatedState())],
      child: Scaffold(body: PostCard(post: post, onTap: () {})),
    ));
    await tester.pumpAndSettle();
    expect(find.text('حليب أطفال'), findsOneWidget);
    expect(find.text('لرضيع عمره ستة أشهر'), findsOneWidget);
    expect(find.text('مجهول'), findsOneWidget);
    expect(find.textContaining('اسم سري'), findsNothing);
  });

  testWidgets('anonymous detail shows its own title and description, no author',
      (tester) async {
    final post = authoredAnonymous;
    await pumpDetail(tester, post.id, posts: [post]);
    expect(find.text('حليب أطفال'), findsWidgets);
    expect(find.text('لرضيع عمره ستة أشهر'), findsOneWidget);
    expect(find.text('مجهول'), findsOneWidget);
    expect(find.textContaining('لا عنوان أو وصف حر'), findsNothing);
    expect(find.textContaining('اسم سري'), findsNothing);
  });
}
