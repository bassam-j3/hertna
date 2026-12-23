import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/swaps/data/datasources/swaps_remote_data_source.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/swap_detail_screen.dart';
import 'package:haretna_mobile/features/swaps/presentation/widgets/swap_ui.dart';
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

/// A donation whose handover the requester already confirmed.
SwapSnapshot _donation({SwapStatus status = SwapStatus.accepted}) =>
    SwapSnapshot(
      id: 's1',
      title: 'إبرة ديكلون',
      status: status,
      version: 2,
      myRole: SwapRole.helper,
      terms: const SwapTerms(
        version: 1,
        assistanceKind: AssistanceKind.donation,
        returnRequired: false,
        conditions: '',
      ),
      proposedTerms: null,
      confirmationState: SwapConfirmationState(
        handover: [
          'requester',
          if (status == SwapStatus.completed) 'helper',
        ],
      ),
      caseHold: false,
      allowedActions:
          status == SwapStatus.accepted ? {SwapAction.handover} : const {},
      termsHistory: const [],
    );

/// A loan after both handovers: the only exchange with a step left.
const _activeSwap = SwapSnapshot(
  id: 's1',
  title: 'تبادل قيد التنفيذ',
  status: SwapStatus.active,
  version: 5,
  myRole: SwapRole.helper,
  terms: SwapTerms(
    version: 1,
    assistanceKind: AssistanceKind.loan,
    returnRequired: true,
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

  group('handover card', () {
    testWidgets('before terms: locked read-only timeline + hint, CTA is terms',
        (tester) async {
      await pumpSwap(tester, _pendingSwap);

      expect(find.byKey(const Key('handover_timeline')), findsOneWidget);
      expect(
        find.text(
          'تُفعّل خطوة التسليم تلقائياً بعد تقديم الشروط وقبولها من صاحب الطلب',
        ),
        findsOneWidget,
      );
      // No radio-looking circles, no tappable steps, no stage buttons.
      expect(find.byIcon(Icons.radio_button_unchecked), findsNothing);
      expect(find.byIcon(Icons.lock_outline_rounded), findsNWidgets(2));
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
      expect(find.byKey(const Key('confirm_return')), findsNothing);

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
      expect(find.byIcon(Icons.lock_outline_rounded), findsNothing);

      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
      await tester.tap(find.text('أؤكد التسليم'));
      await tester.pumpAndSettle();
      expect(swaps.statusMutationCount, 1);
    });

    testWidgets('loan after handover: primary تأكيد الإرجاع for my role',
        (tester) async {
      final swaps = await pumpSwap(tester, _activeSwap);

      expect(find.byKey(const Key('confirm_return')), findsOneWidget);
      expect(find.byKey(const Key('confirm_handover')), findsNothing);
      expect(find.text('تأكيد الإرجاع'), findsOneWidget);
      // handover x2 + the requester's return are done; helper is waiting.
      expect(find.byIcon(Icons.check_circle_rounded), findsNWidgets(3));
      expect(find.byIcon(Icons.schedule_rounded), findsOneWidget);

      await tester.ensureVisible(find.byKey(const Key('confirm_return')));
      await tester.tap(find.byKey(const Key('confirm_return')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('أؤكد الإرجاع'));
      await tester.pumpAndSettle();
      expect(swaps.statusMutationCount, 1);
    });

    testWidgets('donation: three stages, one confirmation, then completed',
        (tester) async {
      final swaps = await pumpSwap(tester, _donation());

      for (final label in ['الشروط', 'التسليم', 'مكتمل']) {
        expect(
          find.descendant(
            of: find.byType(SwapStageProgress),
            matching: find.text(label),
          ),
          findsOneWidget,
        );
      }
      for (final gone in ['التنفيذ', 'الإنجاز', 'الإرجاع']) {
        expect(find.textContaining(gone), findsNothing);
      }
      expect(
        find.text('يكتمل التبادل تلقائياً بمجرد تأكيد التسليم من الطرفين.'),
        findsOneWidget,
      );
      expect(find.text('التسليم — صاحب الطلب'), findsOneWidget);
      expect(find.text('التسليم — المساعد'), findsOneWidget);

      swaps.swap = _donation(status: SwapStatus.completed);
      await tester.ensureVisible(find.byKey(const Key('confirm_handover')));
      await tester.tap(find.byKey(const Key('confirm_handover')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('أؤكد التسليم'));
      await tester.pumpAndSettle();
      expect(
        find.text('اكتمل التبادل. يمكنك الآن تقييم الطرف الآخر.'),
        findsWidgets,
      );
      expect(find.byKey(const Key('confirm_handover')), findsNothing);
      expect(find.byKey(const Key('confirm_return')), findsNothing);
      expect(find.text('تقييم الطرف الآخر'), findsOneWidget);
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
