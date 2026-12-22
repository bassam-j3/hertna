import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/core/session/auth_session_manager.dart';
import 'package:haretna_mobile/core/storage/secure_storage_service.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/auth/data/datasources/auth_remote_data_source.dart';
import 'package:haretna_mobile/features/auth/data/repositories/auth_repository_impl.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/activation_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/credentials_setup_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/recovery_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/widgets/auth_ui.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

double _contrast(Color a, Color b) {
  final x = a.computeLuminance(), y = b.computeLuminance();
  final (hi, lo) = x > y ? (x, y) : (y, x);
  return (hi + 0.05) / (lo + 0.05);
}

/// Every text in [banner] is non-empty and readable on its own background.
void _expectReadable(WidgetTester tester, Finder banner) {
  final box = tester
      .widgetList<Container>(
        find.descendant(of: banner, matching: find.byType(Container)),
      )
      .first
      .decoration! as BoxDecoration;
  final background = box.color!;
  expect(background.a, 1.0);
  final texts = tester.widgetList<Text>(
    find.descendant(of: banner, matching: find.byType(Text)),
  );
  expect(texts, isNotEmpty);
  for (final text in texts) {
    expect(text.data!.trim(), isNotEmpty);
    expect(
      _contrast(text.style!.color!, background),
      greaterThanOrEqualTo(4.5),
      reason: text.data,
    );
  }
}

void main() {
  setUpAll(configureTestFonts);

  // Built lazily: the theme needs the test binding.
  final themes = <String, ThemeData Function()>{
    'light': () => AppTheme.lightTheme,
    'dark': () => AppTheme.darkTheme,
  };
  final screens = <String, Widget>{
    'activation': const ActivationScreen(),
    'recovery': const RecoveryScreen(),
    'credentials setup': const CredentialsSetupScreen(),
    'phone change': const CredentialsSetupScreen(phoneChange: true),
  };

  themes.forEach((themeName, theme) {
    screens.forEach((name, screen) {
      testWidgets('$name banner is readable ($themeName)', (tester) async {
        useTallSurface(tester);
        await tester.pumpWidget(ProviderScope(
          overrides: [authOverride(state: unauthenticatedState())],
          child: MaterialApp(theme: theme(), home: screen),
        ));
        await tester.pumpAndSettle();
        _expectReadable(tester, find.byType(AuthHeader));

        if (name == 'activation') {
          expect(
            find.text(
              'أدخل رمز الإعداد الذي سلّمك إياه مشرف لجنة الحي لتفعيل حسابك، ثم اختر كلمة مرور جديدة (6 أحرف على الأقل).',
            ),
            findsOneWidget,
          );
          expect(
            find.textContaining('الاسم ورقم الهاتف اختياريان'),
            findsOneWidget,
          );
          expect(find.text('* مطلوب'), findsNWidgets(3));
          expect(find.text('(اختياري)'), findsNWidgets(2));
        }
      });
    });

    for (final tone in AuthTone.values) {
      testWidgets('${tone.name} notice is readable ($themeName)',
          (tester) async {
        await tester.pumpWidget(MaterialApp(
          theme: theme(),
          home: Scaffold(body: AuthNotice(text: 'نص', tone: tone)),
        ));
        _expectReadable(tester, find.byType(AuthNotice));
      });
    }
  });

  group('back navigation, signed out', () {
    Future<ProviderContainer> pumpLogin(
      WidgetTester tester, {
      FakeAuthRepository? repository,
    }) async {
      useTallSurface(tester);
      final container = ProviderContainer(overrides: [
        authOverride(state: unauthenticatedState(), repository: repository),
      ]);
      addTearDown(container.dispose);
      await pumpRouterApp(tester, container);
      expect(find.byType(LoginScreen), findsOneWidget);
      return container;
    }

    final entries = <String, (String, Type)>{
      '/activate': ('تفعيل حساب برمز إعداد', ActivationScreen),
      '/recover': ('استعادة الوصول أو تغيير الهاتف', RecoveryScreen),
    };
    entries.forEach((route, entry) {
      final (label, screen) = entry;
      testWidgets('login pushes $route; arrow and system Back return',
          (tester) async {
        await pumpLogin(tester);
        // Survives only if login stayed underneath.
        await tester.enterText(
            find.byKey(const Key('login_phone')), '0912345678');
        for (final systemBack in [false, true]) {
          await tester.ensureVisible(find.text(label));
          await tester.tap(find.text(label));
          await tester.pumpAndSettle();
          expect(find.byType(screen), findsOneWidget);
          if (systemBack) {
            await tester.binding.handlePopRoute();
          } else {
            await tester.tap(find.byKey(const Key('app_back_button')));
          }
          await tester.pumpAndSettle();
          expect(find.byType(screen), findsNothing);
          expect(find.text('0912345678'), findsOneWidget);
        }
      });

      testWidgets('$route opened directly falls back to login',
          (tester) async {
        final container = await pumpLogin(tester);
        for (final systemBack in [false, true]) {
          container.read(appRouterProvider).go(route);
          await tester.pumpAndSettle();
          expect(find.byType(screen), findsOneWidget);
          if (systemBack) {
            await tester.binding.handlePopRoute();
          } else {
            await tester.tap(find.byKey(const Key('app_back_button')));
          }
          await tester.pumpAndSettle();
          expect(find.byType(LoginScreen), findsOneWidget);
        }
      });
    });

    testWidgets('an activation error does not follow the user to login',
        (tester) async {
      await pumpLogin(
        tester,
        repository:
            FakeAuthRepository(loginError: const AuthFailure('رمز غير صالح')),
      );
      await tester.ensureVisible(find.text('تفعيل حساب برمز إعداد'));
      await tester.tap(find.text('تفعيل حساب برمز إعداد'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('activation_token')), 'x');
      for (final key in ['activation_password', 'activation_confirm']) {
        await tester.enterText(find.byKey(Key(key)), 'secret123');
      }
      await tester.ensureVisible(find.text('تفعيل وتسجيل الدخول'));
      await tester.tap(find.text('تفعيل وتسجيل الدخول'));
      await tester.pumpAndSettle();
      expect(find.text('رمز غير صالح'), findsOneWidget);

      await tester.tap(find.byKey(const Key('app_back_button')));
      await tester.pumpAndSettle();
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.text('رمز غير صالح'), findsNothing);
    });
  });

  test('activation and recovery send normalized Syrian phones', () async {
    final adapter =
        JsonAdapter((_) => (status: 400, body: {'message': 'refused'}));
    final storage = SecureStorageService.withStore(MemorySecureKeyValueStore());
    final sessions = AuthSessionManager(storage, (_) async => null);
    addTearDown(sessions.dispose);
    final repository = AuthRepositoryImpl(
      AuthRemoteDataSource(jsonDio(adapter)),
      storage,
      sessions,
    );
    Map sent() => adapter.requests.last.data as Map;

    for (final input in ['0912 345 678', '963912345678', '+963912345678']) {
      await expectLater(
        repository.activate(
            setupToken: 't', password: 'secret123', phone: input),
        throwsA(isA<Failure>()),
      );
      expect(sent()['phone'], '+963912345678');
    }
    await expectLater(
      repository.activate(setupToken: 't', password: 'secret123', phone: ' '),
      throwsA(isA<Failure>()),
    );
    expect(sent().containsKey('phone'), isFalse);

    await expectLater(
      repository.requestRecovery(
        phone: '0912345678',
        mode: 'PHONE_CHANGE',
        newPhone: '0987654321',
      ),
      throwsA(isA<Failure>()),
    );
    expect(sent()['phone'], '+963912345678');
    expect(sent()['newPhone'], '+963987654321');
  });
}
