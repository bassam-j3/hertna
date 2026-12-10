import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/create_request_sheet.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  testWidgets('request creation is REQUEST-only and sends structured anonymity',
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

    // Anonymous mode removes all free text and photo fields.
    expect(find.byKey(const Key('request_title')), findsNothing);
    expect(find.byKey(const Key('anonymous_category')), findsOneWidget);
    expect(find.byKey(const Key('anonymous_need')), findsOneWidget);
    expect(find.byKey(const Key('anonymous_quantity')), findsOneWidget);
    expect(find.byKey(const Key('anonymous_photos')), findsNothing);
    expect(find.textContaining('المعاينة:'), findsOneWidget);

    await tester.ensureVisible(find.text('نشر الطلب'));
    await tester.tap(find.text('نشر الطلب'));
    await tester.pumpAndSettle();

    expect(posts.createCount, 1);
    expect(posts.lastIsAnonymous, isTrue);
    expect(posts.lastTitle, isNull);
    expect(posts.lastDescription, isNull);
    expect(posts.lastCategory, isNull);
    expect(posts.lastAnonymousCategory, NeedCategory.food);
    expect(posts.lastAnonymousNeed, NeedKind.item);
    expect(posts.lastAnonymousQuantity, 1);
    expect(posts.lastNeighborhoodId, 'n1');
  });

  testWidgets('anonymous quantity rejects values above 100', (tester) async {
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
    await tester.enterText(find.byKey(const Key('anonymous_quantity')), '101');
    await tester.ensureVisible(find.text('نشر الطلب'));
    await tester.tap(find.text('نشر الطلب'));
    await tester.pumpAndSettle();

    expect(find.text('الكمية بين 1 و100'), findsOneWidget);
    expect(posts.createCount, 0);
  });
}
