import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/home/presentation/screens/main_shell_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/notifications/presentation/screens/notifications_screen.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/presentation/screens/post_detail_screen.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/post_card.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  Future<ProviderContainer> pumpApp(WidgetTester tester) async {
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
    ]);
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: Consumer(
          builder: (context, ref, _) => MaterialApp.router(
            theme: AppTheme.lightTheme,
            routerConfig: ref.watch(appRouterProvider),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return container;
  }

  testWidgets('home -> post detail -> AppBar back returns to home',
      (tester) async {
    await pumpApp(tester);
    expect(find.byType(HomeScreen), findsOneWidget);

    await tester.tap(find.byType(PostCard).first);
    await tester.pumpAndSettle();
    expect(find.byType(PostDetailScreen), findsOneWidget);
    expect(find.byKey(const Key('app_back_button')), findsOneWidget);

    await tester.tap(find.byKey(const Key('app_back_button')));
    await tester.pumpAndSettle();
    expect(find.byType(PostDetailScreen), findsNothing);
    expect(find.byType(HomeScreen), findsOneWidget);
    expect(find.byType(MainShellScreen), findsOneWidget);
  });

  testWidgets('Android system back from a pushed detail returns to home',
      (tester) async {
    await pumpApp(tester);
    await tester.tap(find.byType(PostCard).first);
    await tester.pumpAndSettle();
    expect(find.byType(PostDetailScreen), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(PostDetailScreen), findsNothing);
    expect(find.byType(HomeScreen), findsOneWidget);
    expect(find.byType(MainShellScreen), findsOneWidget);
  });

  testWidgets('deep-linked detail (go) falls back to /home on back',
      (tester) async {
    final container = await pumpApp(tester);
    container.read(appRouterProvider).go('/posts/${samplePost.id}');
    await tester.pumpAndSettle();
    expect(find.byType(PostDetailScreen), findsOneWidget);
    expect(find.byType(MainShellScreen), findsNothing);

    // System back with nothing underneath must not close the app.
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(HomeScreen), findsOneWidget);
    expect(find.byType(MainShellScreen), findsOneWidget);

    container.read(appRouterProvider).go('/notifications');
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('app_back_button')));
    await tester.pumpAndSettle();
    expect(find.byType(HomeScreen), findsOneWidget);
  });

  testWidgets('notifications bell pushes and back returns to home',
      (tester) async {
    await pumpApp(tester);
    await tester.tap(find.byTooltip('الإشعارات'));
    await tester.pumpAndSettle();
    expect(find.byType(NotificationsScreen), findsOneWidget);
    expect(
        GoRouter.of(tester.element(find.byKey(const Key('app_back_button'))))
            .canPop(),
        isTrue);

    await tester.tap(find.byKey(const Key('app_back_button')));
    await tester.pumpAndSettle();
    expect(find.byType(HomeScreen), findsOneWidget);
  });
}
