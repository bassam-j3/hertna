import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/features/auth/domain/entities/user.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/notifications/domain/entities/notification_item.dart';
import 'package:haretna_mobile/features/notifications/presentation/controllers/notifications_controller.dart';
import 'package:haretna_mobile/features/notifications/presentation/screens/notifications_screen.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/controllers/posts_controller.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/controllers/swaps_controller.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/user_scoped_fakes.dart';
import 'helpers.dart';

const _userA = User(
  id: 'ua',
  name: 'حساب أ',
  phone: '0911111111',
  neighborhood: 'حي أ',
  neighborhoodId: 'n1',
  phoneVerified: true,
);

const _userB = User(
  id: 'ub',
  name: 'حساب ب',
  phone: '0922222222',
  neighborhood: 'حي ب',
  neighborhoodId: 'n1',
  phoneVerified: true,
);

Post _post(String id, String title, {bool mine = false}) => Post(
      id: id,
      title: title,
      description: '',
      category: 'TOOLS',
      urgent: false,
      location: '',
      isAnonymous: false,
      user: const PostAuthor(id: 'x', name: 'جار'),
      viewerIsOwner: mine,
      availability: mine ? PostAvailability.matched : PostAvailability.open,
    );

NotificationItem _note(String id, String title, {bool read = false}) =>
    NotificationItem(
      id: id,
      title: title,
      message: 'رسالة $title',
      type: 'SYSTEM',
      isRead: read,
    );

SwapSnapshot _swap(String id, String title) => SwapSnapshot(
      id: id,
      title: title,
      status: sampleSwap.status,
      version: sampleSwap.version,
      myRole: sampleSwap.myRole,
      terms: sampleSwap.terms,
      proposedTerms: null,
      confirmationState: sampleSwap.confirmationState,
      caseHold: false,
      allowedActions: sampleSwap.allowedActions,
      termsHistory: const [],
    );

void main() {
  setUpAll(configureTestFonts);

  testWidgets(
      'logout then login as another account leaves no residue of the first',
      (tester) async {
    useTallSurface(tester);
    final backend = FakeBackend();
    final auth = UserScopedAuthRepository(backend);
    final posts = UserScopedPostsRepository(
      backend,
      feedByUser: {
        'ua': [_post('fa', 'طلب يراه أ')],
        'ub': [_post('fb', 'طلب يراه ب')],
      },
      mineByUser: {
        'ua': [_post('ma', 'طلب خاص بـ أ', mine: true)],
        'ub': const [],
      },
    );
    final notifications = UserScopedNotificationsRepository(backend, byUser: {
      'ua': [_note('a1', 'إشعار أ الأول'), _note('a2', 'إشعار أ الثاني')],
      'ub': [_note('b1', 'إشعار ب مقروء', read: true)],
    });
    final swaps = UserScopedSwapsRepository(backend, byUser: {
      'ua': [_swap('sa', 'تبادل الحساب أ')],
      'ub': [_swap('sb', 'تبادل الحساب ب')],
    });

    // Real providers everywhere; only the repositories are fakes.
    final container = ProviderContainer(overrides: [
      authControllerProvider.overrideWith(
        (ref) => FakeAuthController(
          ref,
          unauthenticatedState(),
          repository: auth,
          skipSessionCheck: true,
        ),
      ),
      postsRepositoryProvider.overrideWithValue(posts),
      notificationsRepositoryProvider.overrideWithValue(notifications),
      swapsRepositoryProvider.overrideWithValue(swaps),
      mapTileLayersProvider.overrideWithValue(const []),
    ]);
    addTearDown(container.dispose);
    await pumpRouterApp(tester, container);
    expect(find.byType(LoginScreen), findsOneWidget);

    Future<void> loginAs(User user) async {
      auth.currentUser = user;
      await container
          .read(authControllerProvider.notifier)
          .login(phone: user.phone!, password: 'secret-pass');
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
    }

    Finder badgeLabel(String text) => find.descendant(
          of: find.byKey(const Key('home_notifications_badge')),
          matching: find.text(text),
        );

    // ---- Account A ----
    await loginAs(_userA);
    expect(badgeLabel('2'), findsOneWidget);
    expect(find.text('طلب يراه أ'), findsOneWidget);
    await tester.tap(find.byKey(const Key('feed_scope_mine')));
    await tester.pumpAndSettle();
    expect(find.text('طلب خاص بـ أ'), findsOneWidget);
    await tester.tap(find.text('مبادلاتي'));
    await tester.pumpAndSettle();
    expect(find.text('تبادل الحساب أ'), findsOneWidget);

    // ---- Logout ----
    await container.read(authControllerProvider.notifier).logout();
    await tester.pumpAndSettle();
    expect(find.byType(LoginScreen), findsOneWidget);
    expect(find.byType(HomeScreen), findsNothing);
    // The badge poll stopped with the session: no reads while logged out.
    final readsAtLogout = notifications.fetchCount;
    await tester.pump(const Duration(seconds: 95));
    expect(notifications.fetchCount, readsAtLogout);

    // ---- Account B ----
    await loginAs(_userB);
    expect(find.text('حساب ب'), findsNothing); // name is not in the header
    expect(find.text('حي ب'), findsOneWidget);
    expect(find.text('حي أ'), findsNothing);
    // Badge: B has no unread notifications.
    expect(badgeLabel('2'), findsNothing);
    expect(
      tester
          .widget<Badge>(find.byKey(const Key('home_notifications_badge')))
          .isLabelVisible,
      isFalse,
    );
    expect(container.read(notificationsControllerProvider).unreadCount, 0);
    // Feed: back on B's public feed, not A's 'طلباتي'.
    expect(container.read(postsControllerProvider).isMine, isFalse);
    expect(find.text('طلب يراه ب'), findsOneWidget);
    expect(find.text('طلب يراه أ'), findsNothing);
    expect(find.text('طلب خاص بـ أ'), findsNothing);
    await tester.tap(find.byKey(const Key('feed_scope_mine')));
    await tester.pumpAndSettle();
    expect(find.text('طلب خاص بـ أ'), findsNothing);
    expect(find.byKey(const Key('mine_empty')), findsOneWidget);

    // Swaps: only B's.
    await tester.tap(find.text('مبادلاتي'));
    await tester.pumpAndSettle();
    expect(find.text('تبادل الحساب ب'), findsOneWidget);
    expect(find.text('تبادل الحساب أ'), findsNothing);
    final swapState = container.read(swapsControllerProvider);
    expect(swapState.asRequester.map((s) => s.id), ['sb']);

    // Notifications screen: only B's.
    container.read(appRouterProvider).push('/notifications');
    await tester.pumpAndSettle();
    expect(find.byType(NotificationsScreen), findsOneWidget);
    expect(find.text('إشعار ب مقروء'), findsOneWidget);
    expect(find.text('إشعار أ الأول'), findsNothing);
    expect(find.text('إشعار أ الثاني'), findsNothing);
  });
}
