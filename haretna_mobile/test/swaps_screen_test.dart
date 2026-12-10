import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/my_swaps_screen.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/swap_detail_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets('my swaps separates requester and helper roles honestly',
      (tester) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository();
    await tester.pumpWidget(
      testApp(
        child: const MySwapsScreen(),
        overrides: [
          authOverride(),
          swapsOverride(swaps),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('التبادلات'), findsOneWidget);
    expect(find.text('طلباتي'), findsOneWidget);
    expect(find.text('ما أساعد به'), findsOneWidget);
    expect(find.text(sampleSwap.displayTitle), findsOneWidget);
    expect(find.text('مقبول — بانتظار التسليم'), findsOneWidget);

    await tester.tap(find.text('ما أساعد به'));
    await tester.pumpAndSettle();

    expect(find.textContaining('لم تتقدم لمساعدة أي طلب بعد'), findsOneWidget);
  });

  testWidgets('detail drives actions and disclosure scopes from the server',
      (tester) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository();
    await tester.pumpWidget(
      testApp(
        child: const SwapDetailScreen(swapId: 's1'),
        overrides: [
          authOverride(),
          swapsOverride(swaps),
          swapDetailOverride(swaps),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('مقبول — بانتظار التسليم'), findsOneWidget);
    expect(find.text('دورك: صاحب الطلب • الطرف الآخر: المساعد'), findsOneWidget);

    // Only actions the server included are rendered.
    expect(find.text('تأكيد التسليم'), findsOneWidget);
    expect(find.text('إلغاء التبادل قبل التسليم'), findsOneWidget);
    expect(find.text('قبول الشروط المقترحة'), findsNothing);
    expect(find.text('تأكيد الإنجاز'), findsNothing);

    for (final label in const ['الاسم والصورة', 'رقم الهاتف', 'نقطة اللقاء']) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    expect(find.text('مشاركة نقطة لقاء'), findsOneWidget);
    expect(find.textContaining('لا تُحفظ بيانات الطرف الآخر'), findsOneWidget);
    expect(
      find.textContaining('المحادثة داخل التطبيق قادمة لاحقاً'),
      findsOneWidget,
    );
    expect(find.text('فتح نزاع'), findsOneWidget);
  });

  testWidgets('return reminder never mutates the exchange', (tester) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository();
    await tester.pumpWidget(
      testApp(
        child: const SwapDetailScreen(swapId: 's1'),
        overrides: [
          authOverride(),
          swapsOverride(swaps),
          swapDetailOverride(swaps),
        ],
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('return_reminder')));
    await tester.pumpAndSettle();
    expect(find.text('تذكير ودّي'), findsOneWidget);
    expect(find.textContaining('لا يغيّر حالة التبادل'), findsOneWidget);

    await tester.tap(find.text('حسناً'));
    await tester.pumpAndSettle();
    expect(swaps.statusMutationCount, 0);
  });

  testWidgets('counterpart disclosures are transient and shown only on request',
      (tester) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository();
    await tester.pumpWidget(
      testApp(
        child: const SwapDetailScreen(swapId: 's1'),
        overrides: [
          authOverride(),
          swapsOverride(swaps),
          swapDetailOverride(swaps),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('0900000000'), findsNothing);
    await tester.ensureVisible(find.text('عرض ما شاركه الطرف الآخر'));
    await tester.tap(find.text('عرض ما شاركه الطرف الآخر'));
    await tester.pumpAndSettle();

    expect(find.text('0900000000'), findsOneWidget);
    expect(find.text('مدخل البناء'), findsOneWidget);
    expect(find.textContaining('معروضة مؤقتاً فقط'), findsOneWidget);
  });

  testWidgets('rating is offered only on verified COMPLETED exchanges',
      (tester) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository();
    await tester.pumpWidget(
      testApp(
        child: const SwapDetailScreen(swapId: 's2'),
        overrides: [
          authOverride(),
          swapsOverride(swaps),
          swapDetailOverride(swaps),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('مكتمل بتحقق ثنائي'), findsOneWidget);
    expect(find.text('تقييم الطرف الآخر'), findsOneWidget);
    expect(find.text('تأكيد الإنجاز'), findsNothing);
    expect(find.text('تأكيد التسليم'), findsNothing);

    await tester.ensureVisible(find.text('تقييم الطرف الآخر'));
    await tester.tap(find.text('تقييم الطرف الآخر'));
    await tester.pumpAndSettle();

    expect(find.text('إرسال التقييم'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.star_outline).last);
    await tester.pump();
    await tester.tap(find.text('إرسال التقييم'));
    await tester.pumpAndSettle();

    expect(swaps.rateCount, 1);
  });
}
