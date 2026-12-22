import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/home/presentation/screens/main_shell_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

const _prompt = 'اضغط مرة أخرى للخروج من التطبيق';

void main() {
  setUpAll(configureTestFonts);

  late int exits;

  Future<void> pumpApp(WidgetTester tester) async {
    exits = 0;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'SystemNavigator.pop') exits++;
        return null;
      },
    );
    addTearDown(() => tester.binding.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null));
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
    await pumpRouterApp(tester, container);
  }

  int tab(WidgetTester tester) => tester
      .widget<MainShellScreen>(find.byType(MainShellScreen))
      .navigationShell
      .currentIndex;

  for (final (index, label) in [(1, 'الخريطة'), (2, 'مبادلاتي'), (3, 'حسابي')]) {
    testWidgets('Back from $label returns to Home without exiting',
        (tester) async {
      await pumpApp(tester);
      await tester.tap(find.text(label).last);
      await tester.pumpAndSettle();
      expect(tab(tester), index);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(tab(tester), 0);
      expect(find.text(_prompt), findsNothing);
      expect(exits, 0);
    });
  }

  testWidgets('one Back on Home asks, a second one exits', (tester) async {
    await pumpApp(tester);
    await tester.binding.handlePopRoute();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text(_prompt), findsOneWidget);
    expect(exits, 0);
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(exits, 1);
  });

  testWidgets('a second Back after two seconds only asks again',
      (tester) async {
    await pumpApp(tester);
    await tester.binding.handlePopRoute();
    await tester.pump(const Duration(milliseconds: 2100));
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(exits, 0);
    await tester.pump(const Duration(seconds: 3));
  });

  testWidgets('Back closes the add sheet first', (tester) async {
    await pumpApp(tester);
    await tester.tap(find.text('إضافة'));
    await tester.pumpAndSettle();
    expect(find.byType(BottomSheet), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(BottomSheet), findsNothing);
    expect(find.text(_prompt), findsNothing);
    expect(exits, 0);
  });
}
