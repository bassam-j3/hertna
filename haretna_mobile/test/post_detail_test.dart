import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:haretna_mobile/features/posts/data/models/post_model.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/presentation/screens/post_detail_screen.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  Future<void> pumpDetail(WidgetTester tester, String postId) async {
    useTallSurface(tester);
    await tester.pumpWidget(
      testApp(
        child: PostDetailScreen(postId: postId),
        overrides: [
          authOverride(),
          postsRepositoryProvider.overrideWithValue(FakePostsRepository()),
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

  testWidgets('named request from a neighbour offers Apply', (tester) async {
    await pumpDetail(tester, samplePost.id);

    expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
    expect(find.byKey(const Key('anonymous_apply_blocked')), findsNothing);
  });
}
