import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/core/network/api_failure.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/features/auth/data/models/user_model.dart';
import 'package:haretna_mobile/features/auth/data/repositories/auth_repository_impl.dart';
import 'package:haretna_mobile/features/auth/domain/entities/user.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/signup_screen.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/initiatives/data/repositories/initiatives_repository_impl.dart';
import 'package:haretna_mobile/features/initiatives/domain/entities/initiative.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/create_request_sheet.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

const _pending = User(
  id: 'u9',
  name: 'جار جديد',
  phone: '+963944123456',
  neighborhood: 'حي الاختبار',
  neighborhoodId: 'n1',
  verificationStatus: 'PENDING_VERIFICATION',
);
const _bannerText =
    'حسابك بانتظار توثيق لجنة الحي — يمكنك التصفح فقط حالياً.';
const _blockedText =
    'حسابك بانتظار توثيق لجنة الحي. ستُفتح لك صلاحية النشر والمساعدة بعد الموافقة.';

void main() {
  setUpAll(configureTestFonts);

  Future<ProviderContainer> pump(
    WidgetTester tester,
    FakeAuthRepository auth, {
    bool signedIn = true,
  }) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    final swaps = FakeSwapsRepository();
    final container = ProviderContainer(overrides: [
      authOverride(
        state: signedIn
            ? authenticatedState(user: auth.currentUser)
            : unauthenticatedState(),
        repository: auth,
      ),
      authRepositoryProvider.overrideWithValue(auth),
      postsOverride(posts),
      neighborhoodsOverride(posts),
      postsRepositoryProvider.overrideWithValue(posts),
      swapsRepositoryProvider.overrideWithValue(swaps),
      swapsOverride(swaps),
      mapTileLayersProvider.overrideWithValue(const []),
      notificationsRepositoryProvider
          .overrideWithValue(FakeNotificationsRepository()),
      initiativesRepositoryProvider.overrideWithValue(
        FakeInitiativesRepository([
          const Initiative(
            id: 'i1',
            title: 'مبادرة',
            description: '',
            categoryLabel: 'تنظيف',
            status: InitiativeStatus.upcoming,
          ),
        ]),
      ),
    ]);
    addTearDown(container.dispose);
    await pumpRouterApp(tester, container);
    return container;
  }

  Future<void> openSignup(WidgetTester tester) async {
    await tester.ensureVisible(find.byKey(const Key('login_signup')));
    await tester.tap(find.byKey(const Key('login_signup')));
    await tester.pumpAndSettle();
    expect(find.byType(SignupScreen), findsOneWidget);
  }

  Future<void> submit(WidgetTester tester) async {
    await tester.ensureVisible(find.text('إنشاء الحساب'));
    await tester.tap(find.text('إنشاء الحساب'));
    await tester.pumpAndSettle();
  }

  group('sign-up', () {
    testWidgets('opens from login and Back returns there', (tester) async {
      await pump(tester, FakeAuthRepository(), signedIn: false);
      expect(find.text('إنشاء حساب جديد'), findsOneWidget);
      await openSignup(tester);
      expect(
        find.text(
          'بعد إنشاء الحساب، ستتمكن من تصفح الطلبات فوراً، وستُفتح لك صلاحية النشر والمساعدة بعد موافقة لجنة الحي.',
        ),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('app_back_button')));
      await tester.pumpAndSettle();
      expect(find.byType(LoginScreen), findsOneWidget);

      await openSignup(tester);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(LoginScreen), findsOneWidget);
    });

    testWidgets('checks every field before sending', (tester) async {
      final auth = FakeAuthRepository(currentUser: _pending);
      await pump(tester, auth, signedIn: false);
      await openSignup(tester);
      await submit(tester);
      expect(find.text('أدخل اسمك الكامل'), findsOneWidget);
      expect(find.text('أدخل رقم الهاتف'), findsOneWidget);
      expect(find.text('اختر المدينة والحي'), findsNWidgets(2));
      expect(find.text('كلمة المرور 6 أحرف على الأقل'), findsOneWidget);

      await tester.enterText(find.byKey(const Key('signup_phone')), '0112233');
      await tester.enterText(
          find.byKey(const Key('signup_password')), 'secret-1');
      await tester.enterText(
          find.byKey(const Key('signup_confirm')), 'secret-2');
      await submit(tester);
      expect(find.text('رقم الهاتف غير صالح. مثال: 09xxxxxxxx'), findsOneWidget);
      expect(find.text('كلمتا المرور غير متطابقتين'), findsOneWidget);
      expect(auth.signups, isEmpty);
    });

    testWidgets('creates the account and lands on a read-only Home',
        (tester) async {
      final auth = FakeAuthRepository(currentUser: _pending);
      await pump(tester, auth, signedIn: false);
      await openSignup(tester);
      await tester.enterText(
          find.byKey(const Key('signup_name')), 'جار جديد');
      await tester.enterText(
          find.byKey(const Key('signup_phone')), '0944123456');
      await tester.tap(find.byKey(const Key('signup_neighborhood')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('neighborhood_option_n1')));
      await tester.pumpAndSettle();
      await tester.enterText(
          find.byKey(const Key('signup_password')), 'secret-1');
      await tester.enterText(
          find.byKey(const Key('signup_confirm')), 'secret-1');
      await submit(tester);

      expect(auth.signups.single,
          (name: 'جار جديد', phone: '0944123456', neighborhoodId: 'n1'));
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.text(_bannerText), findsOneWidget);
    });

    testWidgets('a refusal stays on the form with its reason', (tester) async {
      await pump(
        tester,
        FakeAuthRepository(loginError: const ConflictFailure('رقم مسجّل')),
        signedIn: false,
      );
      await openSignup(tester);
      await tester.enterText(find.byKey(const Key('signup_name')), 'جار');
      await tester.enterText(
          find.byKey(const Key('signup_phone')), '0944123456');
      await tester.tap(find.byKey(const Key('signup_neighborhood')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('neighborhood_option_n1')));
      await tester.pumpAndSettle();
      await tester.enterText(
          find.byKey(const Key('signup_password')), 'secret-1');
      await tester.enterText(
          find.byKey(const Key('signup_confirm')), 'secret-1');
      await submit(tester);
      expect(find.byType(SignupScreen), findsOneWidget);
      expect(find.text('رقم مسجّل'), findsOneWidget);
    });
  });

  group('restricted mode', () {
    testWidgets('banner shows on Home and Profile, never when verified',
        (tester) async {
      final container =
          await pump(tester, FakeAuthRepository(currentUser: _pending));
      expect(find.text(_bannerText), findsOneWidget);
      container.read(appRouterProvider).go('/profile');
      await tester.pumpAndSettle();
      expect(find.text(_bannerText), findsOneWidget);
    });

    testWidgets('a verified resident sees no banner', (tester) async {
      await pump(tester, FakeAuthRepository());
      expect(find.byKey(const Key('verification_banner')), findsNothing);
      await tester.tap(find.text('إضافة'));
      await tester.pumpAndSettle();
      expect(find.byType(CreateRequestSheet), findsOneWidget);
    });

    testWidgets('a rejected resident reads the reason', (tester) async {
      await pump(
        tester,
        FakeAuthRepository(
          currentUser: const User(
            id: 'u9',
            name: 'جار',
            verificationStatus: 'REJECTED',
            verificationReason: 'العنوان غير معروف',
          ),
        ),
      );
      expect(find.textContaining('السبب: العنوان غير معروف'), findsOneWidget);
    });

    testWidgets('add, help and join are explained instead of opened',
        (tester) async {
      final container =
          await pump(tester, FakeAuthRepository(currentUser: _pending));
      await tester.tap(find.text('إضافة'));
      await tester.pumpAndSettle();
      expect(find.byType(CreateRequestSheet), findsNothing);
      expect(find.text(_blockedText), findsOneWidget);

      for (final (path, button) in [
        ('/posts/p1', 'تقديم عرض مساعدة'),
        ('/initiatives/i1', 'الانضمام إلى المبادرة'),
      ]) {
        ScaffoldMessenger.of(tester.element(find.byType(Scaffold).last))
            .removeCurrentSnackBar();
        container.read(appRouterProvider).go(path);
        await tester.pumpAndSettle();
        expect(find.text(_blockedText), findsNothing);
        await tester.ensureVisible(find.text(button));
        await tester.tap(find.text(button));
        await tester.pumpAndSettle();
        expect(find.byType(AlertDialog), findsNothing);
        expect(find.text(_blockedText), findsOneWidget);
      }
    });

    testWidgets('the decision lifts the restriction without a new sign-in',
        (tester) async {
      final auth = FakeAuthRepository(currentUser: _pending);
      await pump(tester, auth);
      expect(find.text(_bannerText), findsOneWidget);
      auth.currentUser = sampleUser;
      await tester.pump(HomeScreen.notificationPollInterval);
      await tester.pumpAndSettle();
      expect(find.text(_bannerText), findsNothing);
    });
  });

  test('status survives parsing and the offline copy; default is verified', () {
    final user = UserModel.fromJson(const {
      'id': 'u9',
      'name': 'جار',
      'verificationStatus': 'PENDING_VERIFICATION',
    });
    expect(user.isPendingVerification, isTrue);
    expect(user.isVerifiedResident, isFalse);
    expect(UserModel.fromJson(user.toJson()).isPendingVerification, isTrue);
    expect(user.copyWith(name: 'اسم').isPendingVerification, isTrue);
    expect(
      UserModel.fromJson(const {'id': 'u1', 'name': 'أ'}).isVerifiedResident,
      isTrue,
    );
  });

  test('the server refusal is explained', () {
    String message(int status, String? detail) {
      final options = RequestOptions(path: '/x');
      return mapDioException(
        DioException(
          requestOptions: options,
          type: DioExceptionType.badResponse,
          response: Response<dynamic>(
            requestOptions: options,
            statusCode: status,
            data: {'code': 'ACCESS_DENIED', 'detail': detail},
          ),
        ),
      ).message;
    }

    expect(message(403, 'ACCOUNT_PENDING_VERIFICATION'), _blockedText);
    expect(message(403, null), 'هذا الحساب غير مصرح له بهذا الإجراء حالياً.');
    expect(message(409, 'PHONE_ALREADY_REGISTERED'), contains('مسجّل من قبل'));
  });
}
