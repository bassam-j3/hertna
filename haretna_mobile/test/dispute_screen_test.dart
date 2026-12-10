import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/dispute_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets('participant dispute view shows statements and decisions only',
      (tester) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository();
    await tester.pumpWidget(
      testApp(
        child: const DisputeScreen(caseId: 'd1'),
        overrides: [
          authOverride(),
          disputeOverride(swaps),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('نزاع التبادل'), findsOneWidget);
    expect(find.text('قيد المراجعة'), findsOneWidget);
    expect(find.textContaining('التبادل مجمّد'), findsOneWidget);
    expect(find.text('الإفادات'), findsOneWidget);
    expect(find.text('إفادتك'), findsOneWidget);
    expect(find.text('ملخص الإفادة'), findsOneWidget);
    expect(find.text('الأدلة'), findsOneWidget);
    expect(find.text('القرارات والإشعارات'), findsOneWidget);
    expect(find.text('قرار مبدئي'), findsOneWidget);
    expect(
      find.textContaining('لا يوجد في التطبيق أي إجراء إداري'),
      findsOneWidget,
    );

    // No reviewer/admin decision controls on the mobile participant surface.
    expect(find.text('اتخاذ قرار'), findsNothing);
    expect(find.text('تعديل القرار'), findsNothing);
    expect(find.text('إغلاق الحالة'), findsNothing);
  });
}
