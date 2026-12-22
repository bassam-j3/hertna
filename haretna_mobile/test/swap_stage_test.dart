import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/swaps/data/datasources/swaps_remote_data_source.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/swap_detail_screen.dart';
import 'package:haretna_mobile/features/swaps/presentation/widgets/terms_proposal_sheet.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

const _pendingSwap = SwapSnapshot(
  id: 's1',
  title: 'تبادل بانتظار الشروط',
  status: SwapStatus.pending,
  version: 1,
  myRole: SwapRole.helper,
  terms: null,
  proposedTerms: null,
  confirmationState: SwapConfirmationState(),
  caseHold: false,
  allowedActions: {SwapAction.proposeTerms, SwapAction.withdraw},
  termsHistory: [],
);

const _activeSwap = SwapSnapshot(
  id: 's1',
  title: 'تبادل قيد التنفيذ',
  status: SwapStatus.active,
  version: 5,
  myRole: SwapRole.helper,
  terms: SwapTerms(
    version: 1,
    assistanceKind: AssistanceKind.service,
    returnRequired: false,
    conditions: '',
  ),
  proposedTerms: null,
  confirmationState: SwapConfirmationState(
    handover: ['requester', 'helper'],
    fulfillment: ['requester'],
  ),
  caseHold: false,
  allowedActions: {SwapAction.fulfillment},
  termsHistory: [],
);

void main() {
  setUpAll(configureTestFonts);

  Future<FakeSwapsRepository> pumpSwap(
    WidgetTester tester,
    SwapSnapshot swap,
  ) async {
    useTallSurface(tester);
    final swaps = FakeSwapsRepository(swap: swap);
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
    return swaps;
  }

  group('handover & fulfillment card', () {
    testWidgets('before terms: locked read-only timeline + hint, CTA is terms',
        (tester) async {
      await pumpSwap(tester, _pendingSwap);

      expect(find.byKey(const Key('handover_timeline')), findsOneWidget);
      expect(
        find.text(
          'تُفعّل خطوة التسليم والإنجاز تلقائياً بعد تقديم الشروط وقبولها من صاحب الطلب',
        ),
        findsOneWidget,
      );
      // No radio-looking circles, no tappable steps, no stage buttons.
      expect(find.byIcon(Icons.radio_button_unchecked), findsNothing);
      expect(find.byIcon(Icons.lock_outline_rounded), findsNWidgets(4));
      expect(
        find.descendant(
          of: find.byKey(const Key('handover_timeline')),
          matching: find.byWidgetPredicate(
            (widget) => widget is InkWell || widget is ButtonStyleButton,
          ),
        ),
        findsNothing,
      );
      expect(find.byKey(const Key('confirm_handover')), findsNothing);
      expect(find.byKey(const Key('confirm_fulfillment')), findsNothing);

      // The terms CTA is the primary action and comes before the card.
      final cta = find.widgetWithText(FilledButton, 'تقديم شروط التبادل');
      expect(cta, findsOneWidget);
      expect(
        tester.getTopLeft(cta).dy,
        lessThan(
            tester.getTopLeft(find.byKey(const Key('handover_timeline'))).dy),
      );
    });

    testWidgets('handover stage: primary تأكيد التسليم inside the card',
        (tester) async {
      final swaps = await pumpSwap(tester, sampleSwap);

      final button = find.descendant(
        of: find.byKey(const Key('handover_timeline')),
        matching: find.byKey(const Key('confirm_handover')),
      );
      expect(button, findsOneWidget);
      expect(find.text('تأكيد التسليم'), findsOneWidget);
      expect(find.byIcon(Icons.schedule_rounded), findsNWidgets(2));
      expect(find.byIcon(Icons.lock_outline_rounded), findsNWidgets(2));

      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
      await tester.tap(find.text('أؤكد التسليم'));
      await tester.pumpAndSettle();
      expect(swaps.statusMutationCount, 1);
    });

    testWidgets('fulfillment stage: primary تأكيد الإنجاز for my role',
        (tester) async {
      final swaps = await pumpSwap(tester, _activeSwap);

      expect(find.byKey(const Key('confirm_fulfillment')), findsOneWidget);
      expect(find.byKey(const Key('confirm_handover')), findsNothing);
      expect(find.text('تأكيد الإنجاز'), findsOneWidget);
      // handover x2 + requester fulfillment are done; helper is waiting.
      expect(find.byIcon(Icons.check_circle_rounded), findsNWidgets(3));
      expect(find.byIcon(Icons.schedule_rounded), findsOneWidget);

      await tester.ensureVisible(find.byKey(const Key('confirm_fulfillment')));
      await tester.tap(find.byKey(const Key('confirm_fulfillment')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('أؤكد الإنجاز'));
      await tester.pumpAndSettle();
      expect(swaps.statusMutationCount, 1);
    });

    testWidgets('empty terms are shown as لا توجد شروط إضافية', (tester) async {
      await pumpSwap(tester, _activeSwap);
      expect(find.text('لا توجد شروط إضافية'), findsOneWidget);
    });
  });

  group('optional terms text', () {
    testWidgets('sheet submits with an empty, optional description',
        (tester) async {
      useTallSurface(tester);
      TermsProposalResult? result;
      await tester.pumpWidget(
        testApp(
          child: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () async {
                    result = await TermsProposalSheet.show(context);
                  },
                  child: const Text('open'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();

      expect(find.text('الشروط والوصف (اختياري)'), findsOneWidget);
      final field = tester.widget<TextField>(
        find.descendant(
          of: find.byKey(const Key('terms_conditions')),
          matching: find.byType(TextField),
        ),
      );
      expect(field.maxLength, 4000);

      await tester.tap(find.text('إرسال الشروط'));
      await tester.pumpAndSettle();

      expect(find.text('اكتب الشروط بوضوح.'), findsNothing);
      expect(result, isNotNull);
      expect(result!.conditions, '');
      expect(result!.assistanceKind, AssistanceKind.donation);
    });

    test('empty terms are sent as conditions: ""', () async {
      final adapter = JsonAdapter((_) => (status: 201, body: {'id': 't1'}));
      final repository =
          SwapsRepositoryImpl(SwapsRemoteDataSource(jsonDio(adapter)));

      await repository.proposeTerms(
        swapId: 's1',
        expectedVersion: 1,
        assistanceKind: AssistanceKind.service,
        returnRequired: false,
        conditions: '',
      );

      final request = adapter.requests.single;
      expect(request.path, '/swaps/s1/terms');
      final body = request.data as Map<String, dynamic>;
      expect(body.containsKey('conditions'), isTrue);
      expect(body['conditions'], '');
    });
  });
}
