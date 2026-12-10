import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets(
    'login exposes secure activation/recovery paths and no quick login',
    (tester) async {
      useTallSurface(tester);
      await tester.pumpWidget(
        testApp(
          child: const LoginScreen(),
          overrides: [authOverride(state: unauthenticatedState())],
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('login_phone')), findsOneWidget);
      expect(find.byKey(const Key('login_password')), findsOneWidget);
      expect(find.text('تفعيل حساب برمز إعداد'), findsOneWidget);
      expect(find.text('استعادة الوصول أو تغيير الهاتف'), findsOneWidget);

      // No simulated login shortcuts, role pickers, or pre-filled demo users.
      expect(find.textContaining('دخول سريع'), findsNothing);
      expect(find.textContaining('تسجيل حساب'), findsNothing);
      expect(find.textContaining('اختر الدور'), findsNothing);
      expect(find.textContaining('كلمة المرور الافتراضية'), findsNothing);

      await tester.tap(find.text('تسجيل الدخول'));
      await tester.pump();

      expect(find.text('أدخل رقم الهاتف'), findsOneWidget);
      expect(find.text('أدخل كلمة المرور'), findsOneWidget);
    },
  );
}
