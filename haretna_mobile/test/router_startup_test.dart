import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/splash_screen.dart';

import 'fakes/fake_repositories.dart';

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  Widget buildApp(ProviderContainer container) {
    return UncontrolledProviderScope(
      container: container,
      child: Consumer(
        builder: (context, ref, _) => MaterialApp.router(
          theme: AppTheme.lightTheme,
          routerConfig: ref.watch(appRouterProvider),
        ),
      ),
    );
  }

  testWidgets('fresh install with no stored session leaves splash for login',
      (tester) async {
    // Real session check against an empty secure store, as on a fresh install.
    final container = ProviderContainer(overrides: [
      authControllerProvider.overrideWith(
        (ref) => FakeAuthController(ref, const AuthState()),
      ),
    ]);
    addTearDown(container.dispose);

    await tester.pumpWidget(buildApp(container));
    await tester.pumpAndSettle();

    expect(container.read(authControllerProvider).status,
        AuthStatus.unauthenticated);
    expect(find.byType(SplashScreen), findsNothing);
    expect(find.byType(LoginScreen), findsOneWidget);
  });

  testWidgets('auth changes keep the same router instance', (tester) async {
    final container = ProviderContainer(overrides: [
      authControllerProvider.overrideWith(
        (ref) => FakeAuthController(ref, const AuthState()),
      ),
    ]);
    addTearDown(container.dispose);

    await tester.pumpWidget(buildApp(container));
    final first = container.read(appRouterProvider);
    await tester.pumpAndSettle();

    expect(identical(container.read(appRouterProvider), first), isTrue);
  });
}
