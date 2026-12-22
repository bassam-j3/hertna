import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/notifications/domain/entities/notification_item.dart';
import 'package:haretna_mobile/features/notifications/presentation/screens/notifications_screen.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

NotificationItem _unread(String id) => NotificationItem(
      id: id,
      title: 'إشعار $id',
      message: 'رسالة $id',
      type: 'SYSTEM',
      isRead: false,
    );

void main() {
  setUpAll(configureTestFonts);

  Future<FakeNotificationsRepository> pumpApp(WidgetTester tester) async {
    useTallSurface(tester);
    final notifications = FakeNotificationsRepository();
    final posts = FakePostsRepository();
    final container = ProviderContainer(overrides: [
      authOverride(),
      postsRepositoryProvider.overrideWithValue(posts),
      swapsRepositoryProvider.overrideWithValue(FakeSwapsRepository()),
      notificationsRepositoryProvider.overrideWithValue(notifications),
      mapTileLayersProvider.overrideWithValue(const []),
    ]);
    addTearDown(container.dispose);
    await pumpRouterApp(tester, container);
    expect(find.byType(HomeScreen), findsOneWidget);
    return notifications;
  }

  Badge badge(WidgetTester tester) =>
      tester.widget<Badge>(find.byKey(const Key('home_notifications_badge')));

  void expectBadge(WidgetTester tester, int unread) {
    final widget = badge(tester);
    expect(widget.isLabelVisible, unread > 0, reason: 'unread $unread');
    if (unread > 0) expect((widget.label! as Text).data, '$unread');
  }

  /// Steps through the lifecycle states the engine reports (the listener
  /// asserts on skipped transitions).
  Future<void> lifecycle(
    WidgetTester tester,
    List<AppLifecycleState> states,
  ) async {
    for (final state in states) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await tester.pump();
    await tester.pump();
  }

  Future<void> toBackground(WidgetTester tester) => lifecycle(tester, const [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
      ]);

  Future<void> toForeground(WidgetTester tester) => lifecycle(tester, const [
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]);

  /// Background → foreground, as when the user switches back to the app.
  Future<void> backgroundAndResume(WidgetTester tester) async {
    await toBackground(tester);
    await toForeground(tester);
  }

  testWidgets('a new unread notification appears after the app resumes',
      (tester) async {
    final notifications = await pumpApp(tester);
    expectBadge(tester, 0);

    notifications.items = [_unread('n1')];
    await backgroundAndResume(tester);

    expectBadge(tester, 1);
  });

  testWidgets('the poll stops in the background and resumes in foreground',
      (tester) async {
    final notifications = await pumpApp(tester);
    await toBackground(tester);
    final readsWhilePaused = notifications.fetchCount;

    notifications.items = [_unread('n1')];
    await tester.pump(HomeScreen.notificationPollInterval * 3);
    expect(notifications.fetchCount, readsWhilePaused);

    await toForeground(tester);
    expectBadge(tester, 1);
    // ...and the foreground poll is running again.
    notifications.items = [_unread('n1'), _unread('n2')];
    await tester.pump(HomeScreen.notificationPollInterval);
    await tester.pump();
    expectBadge(tester, 2);
  });

  testWidgets('a new unread notification appears on the next poll tick',
      (tester) async {
    final notifications = await pumpApp(tester);
    expectBadge(tester, 0);

    notifications.items = [_unread('n1'), _unread('n2')];
    await tester.pump(const Duration(seconds: 10));
    expectBadge(tester, 0);

    await tester.pump(HomeScreen.notificationPollInterval);
    await tester.pump();
    expectBadge(tester, 2);
  });

  testWidgets('returning to Home from another tab refreshes the badge',
      (tester) async {
    final notifications = await pumpApp(tester);
    expectBadge(tester, 0);

    await tester.tap(find.text('مبادلاتي'));
    await tester.pumpAndSettle();
    notifications.items = [_unread('n1')];
    final readsBefore = notifications.fetchCount;

    await tester.tap(find.text('الرئيسية'));
    await tester.pumpAndSettle();

    expect(notifications.fetchCount, greaterThan(readsBefore));
    expectBadge(tester, 1);
  });

  testWidgets('opening notifications marks read; badge is right on return',
      (tester) async {
    final notifications = await pumpApp(tester);
    notifications.items = [_unread('n1')];
    await backgroundAndResume(tester);
    expectBadge(tester, 1);

    await tester.tap(find.byKey(const Key('home_notifications')));
    await tester.pumpAndSettle();
    expect(find.byType(NotificationsScreen), findsOneWidget);
    await tester.tap(find.text('إشعار n1'));
    await tester.pumpAndSettle();
    // The server now reports it read; a second one arrived meanwhile.
    notifications.items = [
      _unread('n1').copyWith(isRead: true),
      _unread('n2'),
    ];

    await tester.tap(find.byKey(const Key('app_back_button')));
    await tester.pumpAndSettle();
    expect(find.byType(HomeScreen), findsOneWidget);
    expectBadge(tester, 1);
    expect(notifications.items.where((n) => !n.isRead).single.id, 'n2');
  });

  testWidgets('pull-to-refresh on Home also refreshes notifications',
      (tester) async {
    final notifications = await pumpApp(tester);
    notifications.items = [_unread('n1'), _unread('n2'), _unread('n3')];

    final readsBefore = notifications.fetchCount;
    // Same path as the pull gesture: RefreshIndicator → onRefresh.
    tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator)).show();
    await tester.pumpAndSettle();

    expect(notifications.fetchCount, greaterThan(readsBefore));

    expectBadge(tester, 3);
  });
}
