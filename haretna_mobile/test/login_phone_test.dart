import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/core/network/api_failure.dart';
import 'package:haretna_mobile/core/session/auth_session_manager.dart';
import 'package:haretna_mobile/core/storage/secure_storage_service.dart';
import 'package:haretna_mobile/core/utils/phone.dart';
import 'package:haretna_mobile/features/auth/data/datasources/auth_remote_data_source.dart';
import 'package:haretna_mobile/features/auth/data/repositories/auth_repository_impl.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

const _sessionExpired =
    'انتهت صلاحية الجلسة أو تم إلغاؤها. يرجى تسجيل الدخول مجدداً.';

DioException _status(int code, {String path = '/auth/login'}) {
  final options = RequestOptions(path: path);
  return DioException(
    requestOptions: options,
    type: DioExceptionType.badResponse,
    response: Response<dynamic>(requestOptions: options, statusCode: code),
  );
}

void main() {
  setUpAll(configureTestFonts);

  group('normalizeSyrianPhone', () {
    test('local 09 numbers become +9639', () {
      expect(normalizeSyrianPhone('0912345678'), '+963912345678');
      expect(normalizeSyrianPhone(' 0912 345 678 '), '+963912345678');
      expect(normalizeSyrianPhone('0912-345-678'), '+963912345678');
    });

    test('963 / 00963 prefixes become +963', () {
      expect(normalizeSyrianPhone('963912345678'), '+963912345678');
      expect(normalizeSyrianPhone('00963 912 345 678'), '+963912345678');
      expect(normalizeSyrianPhone('00963-9-1234-5678'), '+963912345678');
    });

    test('+9639 numbers are unchanged', () {
      expect(normalizeSyrianPhone('+963912345678'), '+963912345678');
      expect(normalizeSyrianPhone('+963 912 345 678'), '+963912345678');
    });

    test('Arabic-Indic digits are converted', () {
      expect(normalizeSyrianPhone('٠٩١٢٣٤٥٦٧٨'), '+963912345678');
    });

    test('other numbers are only cleaned, never invented', () {
      expect(normalizeSyrianPhone('+44 7700 900123'), '+447700900123');
      expect(normalizeSyrianPhone('12345'), '12345');
      expect(normalizeSyrianPhone(''), '');
    });
  });

  group('401 mapping', () {
    test('login 401 means wrong phone or password', () {
      final failure = mapLoginDioException(_status(401));
      expect(failure, isA<AuthFailure>());
      expect(failure.message, 'رقم الهاتف أو كلمة المرور غير صحيحة');
    });

    test('authenticated 401 keeps the session-expired text', () {
      final failure = mapDioException(_status(401, path: '/auth/me'));
      expect(failure.message, _sessionExpired);
    });

    test('other login failures keep their generic mapping', () {
      expect(mapLoginDioException(_status(429)).message,
          mapDioException(_status(429)).message);
      final network = DioException(
        requestOptions: RequestOptions(path: '/auth/login'),
        type: DioExceptionType.connectionError,
      );
      expect(mapLoginDioException(network), isA<NetworkFailure>());
    });

    test('repository normalizes the phone and maps a rejected login', () async {
      final adapter = JsonAdapter(
        (_) =>
            (status: 401, body: {'statusCode': 401, 'message': 'Unauthorized'}),
      );
      final storage =
          SecureStorageService.withStore(MemorySecureKeyValueStore());
      final sessions = AuthSessionManager(storage, (_) async => null);
      addTearDown(sessions.dispose);
      final repository = AuthRepositoryImpl(
        AuthRemoteDataSource(jsonDio(adapter)),
        storage,
        sessions,
      );

      await expectLater(
        repository.login(phone: '0912 345-678', password: 'wrong-password'),
        throwsA(
          isA<AuthFailure>().having(
            (failure) => failure.message,
            'message',
            'رقم الهاتف أو كلمة المرور غير صحيحة',
          ),
        ),
      );
      final request = adapter.requests.single;
      expect(request.path, '/auth/login');
      expect((request.data as Map)['phone'], '+963912345678');
    });
  });

  testWidgets('login screen shows the wrong-credentials message',
      (tester) async {
    useTallSurface(tester);
    await tester.pumpWidget(
      testApp(
        child: const LoginScreen(),
        overrides: [
          authOverride(
            state: unauthenticatedState(),
            repository: FakeAuthRepository(
              loginError: const AuthFailure(invalidCredentialsMessage),
            ),
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();

    await tester.enterText(find.byKey(const Key('login_phone')), '0912345678');
    await tester.enterText(
        find.byKey(const Key('login_password')), 'secret123');
    await tester.tap(find.text('تسجيل الدخول'));
    await tester.pumpAndSettle();

    expect(find.text('رقم الهاتف أو كلمة المرور غير صحيحة'), findsOneWidget);
    expect(find.textContaining('انتهت صلاحية الجلسة'), findsNothing);
  });
}
