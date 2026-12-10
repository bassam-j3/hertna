import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/profile/presentation/screens/profile_screen.dart';

import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets('profile uses real reputation and regular-user boundaries',
      (tester) async {
    useTallSurface(tester);
    await tester.pumpWidget(
      testApp(
        child: const ProfileScreen(),
        overrides: [authOverride()],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('حسابي'), findsOneWidget);
    expect(find.text('أبو محمد'), findsOneWidget);
    expect(find.text('4.6'), findsOneWidget);
    expect(find.text('متوسط التقييم'), findsOneWidget);
    expect(find.text('تقييمات موثّقة'), findsOneWidget);
    expect(find.text('مساعدة مكتملة'), findsOneWidget);
    expect(find.text('هاتف موثّق'), findsOneWidget);
    expect(find.text('مستخدم عادي'), findsOneWidget);

    // Removed fabricated reputation and mobile-inappropriate admin surfaces.
    expect(find.textContaining('نقاط الثقة'), findsNothing);
    expect(find.textContaining('trustPoints'), findsNothing);
    expect(find.textContaining('مساعدات مقدمة'), findsNothing);
    expect(find.textContaining('إدارة المبادرات'), findsNothing);
    expect(find.textContaining('لوحة الإدارة'), findsNothing);
    expect(find.textContaining('مبادرات'), findsNothing);

    expect(find.text('الجلسات والأجهزة'), findsOneWidget);
    expect(find.text('استعادة الحساب أو تغيير الهاتف'), findsOneWidget);
    expect(find.text('تسجيل الخروج'), findsOneWidget);
  });

  testWidgets('profile editing has no phone field and only name/bio inputs',
      (tester) async {
    useTallSurface(tester);
    await tester.pumpWidget(
      testApp(
        child: const ProfileScreen(),
        overrides: [authOverride()],
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('تعديل الملف'));
    await tester.pumpAndSettle();

    expect(find.text('تعديل الملف الشخصي'), findsOneWidget);
    expect(find.byKey(const Key('profile_name')), findsOneWidget);
    expect(find.byKey(const Key('profile_bio')), findsOneWidget);
    expect(find.byType(TextFormField), findsNWidgets(2));
    expect(
      find.textContaining('لا يمكن تغيير رقم الهاتف من هنا'),
      findsOneWidget,
    );
  });
}
