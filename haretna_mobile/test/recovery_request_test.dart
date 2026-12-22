import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/features/auth/data/datasources/auth_remote_data_source.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/recovery_screen.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  Future<void> submit(
    WidgetTester tester,
    FakeAuthRepository repository, {
    required bool signedIn,
    String? phone,
  }) async {
    useTallSurface(tester);
    await tester.pumpWidget(testApp(
      overrides: [
        authOverride(
          state: signedIn ? null : unauthenticatedState(),
          repository: repository,
        ),
      ],
      child: const RecoveryScreen(),
    ));
    await tester.pumpAndSettle();
    if (phone != null) {
      await tester.enterText(find.byKey(const Key('recovery_phone')), phone);
    }
    await tester.tap(find.text('إرسال طلب المراجعة'));
    await tester.pumpAndSettle();
  }

  testWidgets('signed in: files for the own account and shows the reference',
      (tester) async {
    final repository = FakeAuthRepository();
    await submit(tester, repository, signedIn: true);
    expect(repository.ownRecoveryRequests,
        [(mode: 'REGISTERED_PHONE', newPhone: null)]);
    expect(find.textContaining('1A2B3C4D'), findsOneWidget);
    expect(find.textContaining('الخطوة التالية'), findsOneWidget);
  });

  testWidgets('signed in: a pending request is named, not claimed as new',
      (tester) async {
    final repository = FakeAuthRepository()
      ..recoveryReceipt = (reference: '9F8E7D6C', alreadyOpen: true);
    await submit(tester, repository, signedIn: true);
    expect(find.textContaining('قيد المراجعة بالمرجع 9F8E7D6C'), findsOneWidget);
    expect(find.textContaining('تم تسجيل طلبك'), findsNothing);
  });

  testWidgets('signed in: a refusal is shown, never a success', (tester) async {
    final repository = FakeAuthRepository()
      ..recoveryFailure = const ConflictFailure('حسابات اللجنة لا تُستعاد');
    await submit(tester, repository, signedIn: true);
    expect(find.text('حسابات اللجنة لا تُستعاد'), findsOneWidget);
    expect(find.textContaining('الخطوة التالية'), findsNothing);
  });

  testWidgets('signed out: next step without claiming the phone is registered',
      (tester) async {
    final repository = FakeAuthRepository();
    await submit(tester, repository, signedIn: false, phone: '0944000111');
    expect(repository.ownRecoveryRequests, isEmpty);
    expect(find.textContaining('إن كان الرقم مسجّلاً'), findsOneWidget);
    expect(find.textContaining('الخطوة التالية'), findsOneWidget);
  });

  test('sends the session request to the own-account endpoint', () async {
    final adapter = JsonAdapter((_) => (
          status: 201,
          body: {'requested': true, 'reference': 'AB12CD34', 'alreadyOpen': true},
        ));
    final receipt = await AuthRemoteDataSource(jsonDio(adapter))
        .requestOwnRecovery(mode: 'PHONE_CHANGE', newPhone: '+963944000111');
    expect(receipt, (reference: 'AB12CD34', alreadyOpen: true));
    expect(adapter.requests.single.path, '/auth/recovery/request/mine');
    expect(adapter.requests.single.data,
        {'mode': 'PHONE_CHANGE', 'newPhone': '+963944000111'});
  });
}
