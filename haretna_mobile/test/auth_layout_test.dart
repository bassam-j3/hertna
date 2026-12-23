import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/auth/data/repositories/auth_repository_impl.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/activation_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/signup_screen.dart';
import 'package:haretna_mobile/shared/widgets/haretna_logo.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

/// The auth screens stay centred, full-width in their column and free of
/// overflow, in both themes, on small and wide screens, with large text.
void main() {
  setUpAll(configureTestFonts);

  const screens = <String, Widget>{
    'login': LoginScreen(),
    'signup': SignupScreen(),
    'activation': ActivationScreen(),
  };
  for (final MapEntry(key: name, value: screen) in screens.entries) {
    for (final dark in [false, true]) {
      for (final (size, scale) in const [
        (Size(360, 640), 1.0),
        (Size(320, 640), 1.5),
        (Size(800, 1000), 1.0),
      ]) {
        testWidgets(
            '$name is centred: ${size.width.round()} wide, text x$scale, '
            '${dark ? 'dark' : 'light'}', (tester) async {
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = 1;
          tester.platformDispatcher.textScaleFactorTestValue = scale;
          addTearDown(tester.view.reset);
          addTearDown(tester.platformDispatcher.clearAllTestValues);
          await tester.pumpWidget(
            ProviderScope(
              overrides: [
                authOverride(state: unauthenticatedState()),
                authRepositoryProvider.overrideWithValue(FakeAuthRepository()),
              ],
              child: MaterialApp(
                theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
                home: Directionality(
                  textDirection: TextDirection.rtl,
                  child: screen,
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);

          final centre = size.width / 2;
          final column = tester.getRect(find.byType(Form));
          expect(column.center.dx, closeTo(centre, 0.5));
          expect(column.width, lessThanOrEqualTo(500));
          final parts = find.byWidgetPredicate(
            (widget) => widget is TextField || widget is ButtonStyleButton,
          );
          var seen = 0;
          for (final element in parts.evaluate()) {
            final part = find.byWidget(element.widget);
            // Icon buttons inside a field sit at its end by design.
            if (tester.getSize(part).width < 100) continue;
            seen++;
            final rect = tester.getRect(part);
            expect(rect.center.dx, closeTo(centre, 0.5));
            expect(rect.width, greaterThanOrEqualTo(column.width - 40));
          }
          expect(seen, greaterThanOrEqualTo(5));

          if (name != 'login') return;
          expect(
            tester.getCenter(find.byType(HaretnaLogo)).dx,
            closeTo(centre, 0.5),
          );
          for (final text in [
            'أهلاً بك من جديد',
            'ادخل برقم هاتفك وكلمة المرور.',
            'إنشاء حساب جديد',
            'تفعيل حساب برمز إعداد',
            'استعادة الوصول أو تغيير الهاتف',
          ]) {
            expect(
              tester.widget<Text>(find.text(text)).textAlign,
              TextAlign.center,
              reason: text,
            );
          }
          // The way in for a new neighbor is visible without scrolling.
          if (size == const Size(360, 640)) {
            expect(
              tester.getRect(find.byKey(const Key('login_signup'))).bottom,
              lessThanOrEqualTo(size.height),
            );
          }
        });
      }
    }
  }
}
