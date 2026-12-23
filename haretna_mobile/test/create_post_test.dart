import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/create_request_sheet.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets('anonymous requests use the same form as named ones',
      (tester) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    await tester.pumpWidget(
      testApp(
        overrides: [
          authOverride(state: authenticatedState()),
          postsOverride(posts),
          neighborhoodsOverride(posts),
        ],
        child: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: ElevatedButton(
                onPressed: () => CreateRequestSheet.show(context),
                child: const Text('فتح'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('إعارة'), findsNothing);
    expect(find.text('هدية'), findsNothing);

    await tester.tap(find.text('فتح'));
    await tester.pumpAndSettle();

    expect(find.text('طلب مساعدة جديد'), findsOneWidget);
    expect(find.textContaining('(REQUEST)'), findsOneWidget);
    expect(find.byKey(const Key('request_title')), findsOneWidget);

    await tester.tap(find.byKey(const Key('anonymous_switch')));
    await tester.pumpAndSettle();

    // Only the photo goes away; every other field stays editable.
    for (final key in const [
      'request_title',
      'request_category',
      'request_description',
      'request_neighborhood',
      'urgency_urgent',
    ]) {
      expect(find.byKey(Key(key)), findsOneWidget, reason: key);
    }
    expect(find.byKey(const Key('request_photo')), findsNothing);
    expect(find.byKey(const Key('anonymous_photo_note')), findsOneWidget);
    expect(find.text('نوع الحاجة'), findsNothing);
    expect(find.textContaining('يُخفي اسمك ورقم هاتفك'), findsOneWidget);

    await tester.enterText(
        find.byKey(const Key('request_title')), 'حليب أطفال');
    await tester.enterText(
        find.byKey(const Key('request_description')), 'لرضيع عمره ستة أشهر');
    await tester.tap(find.text('طعام'));
    await tester.ensureVisible(find.text('نشر الطلب'));
    await tester.tap(find.text('نشر الطلب'));
    await tester.pumpAndSettle();

    // The type of help is the requester's to state; nothing is assumed.
    expect(find.text('اختر نوع المساعدة المطلوبة.'), findsOneWidget);
    expect(posts.createCount, 0);
    await tester.tap(find.byKey(const Key('assistance_type_LOAN')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('نشر الطلب'));
    await tester.tap(find.text('نشر الطلب'));
    await tester.pumpAndSettle();

    expect(posts.createCount, 1);
    expect(posts.lastAssistanceType, AssistanceKind.loan);
    expect(posts.lastIsAnonymous, isTrue);
    expect(posts.lastTitle, 'حليب أطفال');
    expect(posts.lastDescription, 'لرضيع عمره ستة أشهر');
    expect(posts.lastCategory, 'طعام');
    expect(posts.lastImage, isNull);
    expect(posts.lastNeighborhoodId, 'n1');
  });

  testWidgets('anonymous requests still require a title', (tester) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    await tester.pumpWidget(
      testApp(
        overrides: [
          authOverride(state: authenticatedState()),
          postsOverride(posts),
          neighborhoodsOverride(posts),
        ],
        child: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: ElevatedButton(
                onPressed: () => CreateRequestSheet.show(context),
                child: const Text('فتح'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('فتح'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('anonymous_switch')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('نشر الطلب'));
    await tester.tap(find.text('نشر الطلب'));
    await tester.pumpAndSettle();

    expect(find.text('أدخل عنوان الطلب'), findsOneWidget);
    expect(posts.createCount, 0);
  });
}
