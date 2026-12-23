import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/posts/data/models/post_model.dart';
import 'package:haretna_mobile/features/posts/domain/entities/neighborhood.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/create_request_sheet.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/post_card.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/widgets/terms_proposal_sheet.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

/// The requester chooses the type of help; the helper's terms inherit it.
void main() {
  setUpAll(configureTestFonts);

  Map<String, dynamic> postJson(Object? type) => {
        'id': 'p1',
        'title': 'سلم',
        'category': 'أدوات',
        'createdAt': '2026-12-01T10:00:00.000Z',
        'urgent': false,
        'isAnonymous': false,
        'assistanceType': type,
      };

  Future<void> openSheet(
    WidgetTester tester, {
    required AssistanceKind? requestType,
    SwapTerms? previous,
    required void Function(TermsProposalResult?) onResult,
  }) async {
    useTallSurface(tester);
    await tester.pumpWidget(testApp(
      child: Scaffold(
        body: Builder(
          builder: (context) => ElevatedButton(
            onPressed: () async => onResult(await TermsProposalSheet.show(
              context,
              previous: previous,
              requestType: requestType,
            )),
            child: const Text('فتح'),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('فتح'));
    await tester.pumpAndSettle();
  }

  test('requests and exchanges carry the type; older ones carry none', () {
    for (final kind in AssistanceKind.values) {
      expect(PostModel.fromJson(postJson(kind.code)).assistanceType, kind);
    }
    expect(PostModel.fromJson(postJson(null)).assistanceType, isNull);
    expect(AssistanceKind.values.map((kind) => kind.label),
        ['تبرع', 'إعارة', 'خدمة']);
  });

  for (final kind in AssistanceKind.values) {
    testWidgets('the card shows ${kind.code}', (tester) async {
      useTallSurface(tester);
      await tester.pumpWidget(testApp(
        child: Scaffold(
          body: PostCard(
            post: PostModel.fromJson(postJson(kind.code)),
            onTap: () {},
          ),
        ),
      ));
      expect(find.byKey(Key('assistance_${kind.code}')), findsOneWidget);
      expect(find.text(kind.label), findsOneWidget);
    });

    testWidgets('terms for ${kind.code} show the type locked', (tester) async {
      TermsProposalResult? result;
      await openSheet(
        tester,
        requestType: kind,
        // An earlier proposal of another kind must not leak through.
        previous: SwapTerms(
          version: 1,
          assistanceKind: AssistanceKind.loan,
          returnRequired: true,
          dueAt: DateTime.now().add(const Duration(days: 5)),
          conditions: 'شروط سابقة',
        ),
        onResult: (value) => result = value,
      );
      expect(find.byKey(const Key('terms_locked_type')), findsOneWidget);
      expect(find.text('نوع المساعدة: ${kind.label}'), findsOneWidget);
      expect(find.byType(SegmentedButton<AssistanceKind>), findsNothing);
      expect(
        find.text('تاريخ الإرجاع المطلوب'),
        kind == AssistanceKind.loan ? findsOneWidget : findsNothing,
      );
      await tester.tap(find.text('إرسال الشروط'));
      await tester.pumpAndSettle();
      expect(result!.assistanceKind, kind);
      expect(result!.dueAt, kind == AssistanceKind.loan ? isNotNull : isNull);
    });
  }

  testWidgets('a loan cannot be proposed without a return date',
      (tester) async {
    TermsProposalResult? result;
    await openSheet(
      tester,
      requestType: AssistanceKind.loan,
      onResult: (value) => result = value,
    );
    await tester.enterText(find.byType(TextFormField), 'شروط');
    await tester.tap(find.text('إرسال الشروط'));
    await tester.pumpAndSettle();
    expect(find.text('الإعارة تتطلب تاريخ إرجاع.'), findsOneWidget);
    expect(result, isNull);
  });

  testWidgets('a request without a type still lets the helper pick',
      (tester) async {
    await openSheet(tester, requestType: null, onResult: (_) {});
    expect(find.byKey(const Key('terms_locked_type')), findsNothing);
    expect(find.byType(SegmentedButton<AssistanceKind>), findsOneWidget);
  });

  testWidgets('the neighborhood list filters by city and by typed name',
      (tester) async {
    useTallSurface(tester);
    Neighborhood hood(String id, String city, String name) =>
        Neighborhood(id: id, city: city, name: name, slug: id);
    final posts = FakePostsRepository(neighborhoods: [
      hood('a', 'حلب', 'الميدان'),
      hood('n1', 'دمشق', 'الميدان'),
      hood('m', 'دمشق', 'أبو رمانة'),
      hood('h', 'حمص', 'الوعر'),
      hood('q', 'حماة', 'القصور'),
    ]);
    await tester.pumpWidget(testApp(
      overrides: [
        authOverride(state: authenticatedState()),
        postsOverride(posts),
        neighborhoodsOverride(posts),
      ],
      child: Scaffold(
        body: Builder(
          builder: (context) => ElevatedButton(
            onPressed: () => CreateRequestSheet.show(context),
            child: const Text('فتح'),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('فتح'));
    await tester.pumpAndSettle();
    final field = find.byKey(const Key('request_neighborhood'));
    await tester.ensureVisible(field);
    await tester.tap(field);
    await tester.pumpAndSettle();

    Finder option(String id) => find.byKey(Key('neighborhood_option_$id'));
    // Opens on the city of the current choice.
    expect(option('n1'), findsOneWidget);
    expect(option('a'), findsNothing);
    await tester.tap(find.byKey(const Key('neighborhood_city_حمص')));
    await tester.pumpAndSettle();
    expect(option('h'), findsOneWidget);
    expect(option('n1'), findsNothing);

    // Typing searches every city and forgives أ/ا and ة/ه.
    final search = find.byKey(const Key('neighborhood_search'));
    await tester.enterText(search, 'الميدان');
    await tester.pumpAndSettle();
    expect(option('n1'), findsOneWidget);
    expect(option('a'), findsOneWidget);
    expect(option('h'), findsNothing);
    await tester.enterText(search, 'غير موجود');
    await tester.pumpAndSettle();
    expect(find.text('لا يوجد حي بهذا الاسم.'), findsOneWidget);
    await tester.enterText(search, 'ابو رمانه');
    await tester.pumpAndSettle();
    await tester.tap(option('m'));
    await tester.pumpAndSettle();
    expect(find.textContaining('أبو رمانة'), findsOneWidget);
  });
}
