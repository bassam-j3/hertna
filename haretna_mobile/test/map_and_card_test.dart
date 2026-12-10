import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/map/presentation/screens/map_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets('map is a canonical neighborhood and four-band list, not GPS',
      (tester) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    await tester.pumpWidget(
      testApp(
        child: const MapScreen(),
        overrides: [
          authOverride(),
          postsOverride(posts),
          neighborhoodsOverride(posts),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('استكشاف الأحياء'), findsOneWidget);
    expect(find.text('الحي المرجعي'), findsOneWidget);
    expect(find.byKey(const Key('map_neighborhood')), findsOneWidget);
    expect(find.textContaining('لا يطلب التطبيق GPS'), findsOneWidget);

    for (final label in const ['نفس الحي', 'قريب', 'بعيد', 'غير محدد']) {
      expect(find.text(label), findsOneWidget, reason: label);
    }

    expect(find.textContaining('دمشق'), findsNothing);
    expect(find.textContaining('لا يعرض موقعك'), findsOneWidget);
  });

  testWidgets('band selection filters posts without creating or mutating data',
      (tester) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    await tester.pumpWidget(
      testApp(
        child: const MapScreen(),
        overrides: [
          authOverride(),
          postsOverride(posts),
          neighborhoodsOverride(posts),
        ],
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('بعيد'));
    await tester.pumpAndSettle();
    expect(find.text('لا توجد طلبات ضمن هذا النطاق والحي.'), findsOneWidget);

    await tester.tap(find.text('قريب'));
    await tester.pumpAndSettle();
    expect(find.text(anonymousPost.structuredSummary), findsOneWidget);
    expect(find.text(samplePost.title), findsNothing);
    expect(posts.createCount, 0);
  });
}
