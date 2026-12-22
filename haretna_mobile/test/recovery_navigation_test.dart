import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/credentials_setup_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/recovery_screen.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/profile/presentation/screens/profile_screen.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';
import 'package:haretna_mobile/shared/widgets/app_button.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  Future<ProviderContainer> pumpApp(
    WidgetTester tester, {
    bool signedIn = true,
    FakeAuthRepository? authRepository,
  }) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    final swaps = FakeSwapsRepository();
    final container = ProviderContainer(overrides: [
      authOverride(
        state: signedIn ? null : unauthenticatedState(),
        repository: authRepository,
      ),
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
    return container;
  }

  Future<void> openRecoveryFromProfile(
    WidgetTester tester,
    ProviderContainer container,
  ) async {
    container.read(appRouterProvider).go('/profile');
    await tester.pumpAndSettle();
    expect(find.byType(ProfileScreen), findsOneWidget);
    final entry = find.text('استعادة الحساب أو تغيير الهاتف');
    await tester.ensureVisible(entry);
    await tester.tap(entry);
    await tester.pumpAndSettle();
  }

  group('signed in', () {
    testWidgets('Profile opens /recover and Back returns to Profile',
        (tester) async {
      final container = await pumpApp(tester);
      await openRecoveryFromProfile(tester, container);

      // Not bounced to /home.
      expect(find.byType(RecoveryScreen), findsOneWidget);
      expect(find.byType(HomeScreen), findsNothing);
      // The signed-out link back to login is not offered.
      expect(find.text('العودة لتسجيل الدخول'), findsNothing);
      // The current phone is prefilled.
      expect(find.text(sampleUser.phone!), findsOneWidget);

      await tester.tap(find.byKey(const Key('app_back_button')));
      await tester.pumpAndSettle();
      expect(find.byType(RecoveryScreen), findsNothing);
      expect(find.byType(ProfileScreen), findsOneWidget);
    });

    testWidgets('phone change setup opens on top and Back unwinds to Profile',
        (tester) async {
      final container = await pumpApp(tester);
      await openRecoveryFromProfile(tester, container);

      await tester.ensureVisible(
          find.byKey(const Key('recovery_open_phone_change')));
      await tester.tap(find.byKey(const Key('recovery_open_phone_change')));
      await tester.pumpAndSettle();
      final setup = tester
          .widget<CredentialsSetupScreen>(find.byType(CredentialsSetupScreen));
      expect(setup.phoneChange, isTrue);
      expect(find.text('إكمال تغيير الهاتف'), findsWidgets);

      // System Back -> recovery screen; AppBar back -> Profile.
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(CredentialsSetupScreen), findsNothing);
      expect(find.byType(RecoveryScreen), findsOneWidget);

      await tester.tap(find.byKey(const Key('app_back_button')));
      await tester.pumpAndSettle();
      expect(find.byType(ProfileScreen), findsOneWidget);
    });

    testWidgets('/recovery-setup?mode=phone-change is reachable directly',
        (tester) async {
      final container = await pumpApp(tester);
      container.read(appRouterProvider).go('/profile');
      await tester.pumpAndSettle();
      container
          .read(appRouterProvider)
          .push('/recovery-setup?mode=phone-change');
      await tester.pumpAndSettle();
      expect(find.byType(CredentialsSetupScreen), findsOneWidget);

      await tester.tap(find.byKey(const Key('app_back_button')));
      await tester.pumpAndSettle();
      expect(find.byType(ProfileScreen), findsOneWidget);
    });

    testWidgets('completing a phone change ends the now-revoked session',
        (tester) async {
      final auth = FakeAuthRepository();
      final container = await pumpApp(tester, authRepository: auth);
      container.read(appRouterProvider).go('/profile');
      await tester.pumpAndSettle();
      container
          .read(appRouterProvider)
          .push('/recovery-setup?mode=phone-change');
      await tester.pumpAndSettle();

      final fields = find.byType(TextFormField);
      await tester.enterText(fields.at(0), 'setup-token');
      await tester.enterText(fields.at(1), 'secret123');
      await tester.enterText(fields.at(2), 'secret123');
      final submit = find.byType(AppButton);
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(auth.logoutCount, 1);
      expect(container.read(authControllerProvider).isAuthenticated, isFalse);
      // Lands on login with the success notice kept.
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.textContaining('سجّل الدخول بالرقم الجديد'), findsOneWidget);
    });

    testWidgets('login and activation still send a signed-in user home',
        (tester) async {
      final container = await pumpApp(tester);
      for (final location in const ['/login', '/activate']) {
        container.read(appRouterProvider).go(location);
        await tester.pumpAndSettle();
        expect(find.byType(HomeScreen), findsOneWidget, reason: location);
      }
    });
  });

  group('signed out (unchanged)', () {
    testWidgets('recovery is reachable and protected routes go to login',
        (tester) async {
      final container = await pumpApp(tester, signedIn: false);
      expect(find.byType(LoginScreen), findsOneWidget);

      container.read(appRouterProvider).go('/recover');
      await tester.pumpAndSettle();
      expect(find.byType(RecoveryScreen), findsOneWidget);
      expect(find.text('العودة لتسجيل الدخول'), findsOneWidget);
      expect(find.byKey(const Key('app_back_button')), findsNothing);

      await tester.ensureVisible(
          find.byKey(const Key('recovery_open_phone_change')));
      await tester.tap(find.byKey(const Key('recovery_open_phone_change')));
      await tester.pumpAndSettle();
      expect(find.byType(CredentialsSetupScreen), findsOneWidget);
      expect(find.text('العودة لطلب الاستعادة'), findsOneWidget);

      container.read(appRouterProvider).go('/profile');
      await tester.pumpAndSettle();
      expect(find.byType(LoginScreen), findsOneWidget);
    });
  });
}
