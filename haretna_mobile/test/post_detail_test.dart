import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/presentation/screens/post_detail_screen.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(configureTestFonts);

  Future<void> pumpDetail(WidgetTester tester, String postId) async {
    useTallSurface(tester);
    await tester.pumpWidget(
      testApp(
        child: PostDetailScreen(postId: postId),
        overrides: [
          authOverride(),
          postsRepositoryProvider.overrideWithValue(FakePostsRepository()),
          swapsRepositoryProvider.overrideWithValue(FakeSwapsRepository()),
        ],
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('anonymous request shows no Apply button, only the reason',
      (tester) async {
    await pumpDetail(tester, anonymousPost.id);

    expect(find.text('تقديم عرض مساعدة'), findsNothing);
    expect(find.byType(FilledButton), findsNothing);
    expect(find.byKey(const Key('anonymous_apply_blocked')), findsOneWidget);
    expect(
      find.text(
        'هذا طلب مجهول الهوية؛ لا يمكن التقدّم للمساعدة عليه حفاظاً على خصوصية صاحبه.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('named request from a neighbour offers Apply', (tester) async {
    await pumpDetail(tester, samplePost.id);

    expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
    expect(find.byKey(const Key('anonymous_apply_blocked')), findsNothing);
  });
}
