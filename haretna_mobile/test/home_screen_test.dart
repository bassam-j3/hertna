import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets('home shows real requests with coarse bands and no fake geography',
      (tester) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    await tester.pumpWidget(
      testApp(
        child: const HomeScreen(),
        overrides: [
          authOverride(),
          postsOverride(posts),
          neighborhoodsOverride(posts),
        ],
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('حارتنا'), findsOneWidget);
    expect(find.text('حي الاختبار'), findsWidgets);
    expect(find.text(samplePost.title), findsOneWidget);

    for (final label in const ['كل المسافات', 'نفس الحي', 'قريب', 'بعيد', 'غير محدد']) {
      expect(find.text(label), findsOneWidget, reason: label);
    }

    expect(find.textContaining('1.2 كم'), findsNothing);
    expect(find.textContaining('كم منك'), findsNothing);
    expect(find.textContaining('دمشق'), findsNothing);
    expect(find.byKey(const Key('home_search')), findsOneWidget);
  });

  testWidgets('home band filter is coarse and client-side', (tester) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    await tester.pumpWidget(
      testApp(
        child: const HomeScreen(),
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

    expect(find.text('لا توجد طلبات مطابقة حاليًا.'), findsOneWidget);
    expect(find.text(samplePost.title), findsNothing);
    expect(posts.createCount, 0);
  });
}
