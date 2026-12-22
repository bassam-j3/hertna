import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/swap_detail_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

SwapSnapshot _swap({
  required SwapStatus status,
  required SwapRole role,
  SwapConfirmationState confirmations = const SwapConfirmationState(),
}) {
  return SwapSnapshot(
    id: 's1',
    title: 'تبادل ملابس',
    status: status,
    version: 3,
    myRole: role,
    terms: const SwapTerms(
      version: 1,
      assistanceKind: AssistanceKind.donation,
      returnRequired: false,
      conditions: '',
    ),
    proposedTerms: null,
    confirmationState: confirmations,
    caseHold: false,
    allowedActions: {
      if (status == SwapStatus.accepted) SwapAction.handover,
      if (status == SwapStatus.active) SwapAction.fulfillment,
      SwapAction.disclose,
      SwapAction.grantConsent,
      SwapAction.revokeConsent,
      SwapAction.readCounterpartDisclosures,
    },
    termsHistory: const [],
  );
}

void main() {
  setUpAll(configureTestFonts);

  Future<FakeSwapsRepository> pump(
    WidgetTester tester, {
    FakeSwapsRepository? repository,
  }) async {
    useTallSurface(tester);
    final swaps = repository ?? FakeSwapsRepository();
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

  Future<void> tapKey(WidgetTester tester, String key) async {
    final finder = find.byKey(Key(key));
    await tester.ensureVisible(finder);
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  group('disclosure cards', () {
    testWidgets('grant success shows the green shared state and a SnackBar',
        (tester) async {
      final swaps = await pump(tester);
      expect(find.byKey(const Key('disclosure_unshared_PHONE')), findsOneWidget);
      expect(find.byKey(const Key('disclosure_shared_PHONE')), findsNothing);
      // Nothing is shared yet, so there is nothing to revoke.
      expect(find.byKey(const Key('disclosure_revoke_PHONE')), findsNothing);

      await tapKey(tester, 'disclosure_share_PHONE');
      expect(find.text('مشاركة رقم الهاتف'), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'مشاركة'));
      await tester.pumpAndSettle();

      expect(swaps.consentCalls.single,
          (action: 'grant', scope: DisclosureScope.phone));
      expect(find.byKey(const Key('disclosure_shared_PHONE')), findsOneWidget);
      expect(find.text('تمت المشاركة ✓'), findsOneWidget);
      final button = tester.widget<ButtonStyleButton>(
          find.byKey(const Key('disclosure_share_PHONE')));
      expect(button.onPressed, isNull);
      expect(
        find.descendant(
          of: find.byKey(const Key('disclosure_share_PHONE')),
          matching: find.text('تمت المشاركة'),
        ),
        findsOneWidget,
      );
      expect(find.byKey(const Key('swap_notice_snackbar')), findsOneWidget);
      expect(
        find.descendant(
          of: find.byKey(const Key('swap_notice_snackbar')),
          matching: find.text('تمت مشاركة رقم الهاتف مع الطرف الآخر فقط ✓'),
        ),
        findsOneWidget,
      );
      // Other scopes stay unshared: nothing is shared implicitly.
      expect(find.byKey(const Key('disclosure_shared_IDENTITY')), findsNothing);
      expect(find.byKey(const Key('disclosure_unshared_IDENTITY')),
          findsOneWidget);
    });

    testWidgets('meeting point is shared with its text', (tester) async {
      await pump(tester);
      await tapKey(tester, 'disclosure_share_MEETING_POINT');
      await tester.enterText(find.byType(TextField), 'باب المسجد الكبير');
      await tester.tap(find.widgetWithText(FilledButton, 'مشاركة'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'مشاركة اللقطة'));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('disclosure_shared_MEETING_POINT')),
          findsOneWidget);
      expect(find.text('باب المسجد الكبير'), findsOneWidget);
    });

    testWidgets('a server refusal shows an Arabic error and changes nothing',
        (tester) async {
      final swaps = FakeSwapsRepository()
        ..disclosureFailure = const ConflictFailure('conflict');
      await pump(tester, repository: swaps);

      await tapKey(tester, 'disclosure_share_IDENTITY');
      await tester.tap(find.widgetWithText(FilledButton, 'مشاركة'));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('disclosure_shared_IDENTITY')), findsNothing);
      expect(find.byKey(const Key('swap_error_snackbar')), findsOneWidget);
      expect(
        find.descendant(
          of: find.byKey(const Key('swap_error_snackbar')),
          matching: find.textContaining('تعذرت مشاركة الاسم والصورة'),
        ),
        findsOneWidget,
      );
      // The share button is usable again for a retry.
      final button = tester.widget<ButtonStyleButton>(
          find.byKey(const Key('disclosure_share_IDENTITY')));
      expect(button.onPressed, isNotNull);
    });

    testWidgets('revoke returns the card to the unshared state',
        (tester) async {
      final swaps = FakeSwapsRepository()
        ..ownDisclosures =
            const OwnDisclosures({DisclosureScope.identity: null});
      await pump(tester, repository: swaps);
      expect(
          find.byKey(const Key('disclosure_shared_IDENTITY')), findsOneWidget);

      await tapKey(tester, 'disclosure_revoke_IDENTITY');
      await tester.tap(find.widgetWithText(FilledButton, 'سحب الإذن'));
      await tester.pumpAndSettle();

      expect(swaps.consentCalls.single,
          (action: 'revoke', scope: DisclosureScope.identity));
      expect(find.byKey(const Key('disclosure_shared_IDENTITY')), findsNothing);
      expect(find.byKey(const Key('disclosure_unshared_IDENTITY')),
          findsOneWidget);
      expect(find.byKey(const Key('disclosure_revoke_IDENTITY')), findsNothing);
      expect(
        find.descendant(
          of: find.byKey(const Key('swap_notice_snackbar')),
          matching: find.textContaining('تم سحب إذن الاسم والصورة'),
        ),
        findsOneWidget,
      );
    });

    testWidgets('an older API without the own-state read keeps revoke open',
        (tester) async {
      final swaps = FakeSwapsRepository()..ownDisclosures = null;
      await pump(tester, repository: swaps);
      expect(find.byKey(const Key('disclosure_revoke_PHONE')), findsOneWidget);
      expect(find.byKey(const Key('disclosure_unshared_PHONE')), findsNothing);

      await tapKey(tester, 'disclosure_share_PHONE');
      await tester.tap(find.widgetWithText(FilledButton, 'مشاركة'));
      await tester.pumpAndSettle();
      // Tracked for this session even without the server read.
      expect(find.byKey(const Key('disclosure_shared_PHONE')), findsOneWidget);
    });
  });

  group('counterpart snapshot', () {
    testWidgets('shows what the other side shared and refreshes',
        (tester) async {
      final swaps = FakeSwapsRepository()
        ..counterpartDisclosures = const CounterpartDisclosures();
      await pump(tester, repository: swaps);

      await tester.ensureVisible(find.text('عرض ما شاركه الطرف الآخر'));
      await tester.tap(find.text('عرض ما شاركه الطرف الآخر'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('counterpart_empty')), findsOneWidget);

      // The counterpart shares; a refresh fetches fresh data.
      swaps.counterpartDisclosures = const CounterpartDisclosures(
        identity: DisclosureIdentity(name: 'أم سامر'),
        phone: '0933000000',
        meetingPoint: 'مدخل البناء',
      );
      await tapKey(tester, 'counterpart_refresh');
      expect(swaps.counterpartReads, 2);
      expect(find.byKey(const Key('counterpart_empty')), findsNothing);
      expect(find.text('أم سامر'), findsOneWidget);
      expect(find.text('0933000000'), findsOneWidget);
      expect(find.text('مدخل البناء'), findsOneWidget);
    });
  });

  group('partial confirmation banner', () {
    Future<void> expectBanner(
      WidgetTester tester,
      SwapSnapshot swap,
      String text,
    ) async {
      await pump(tester, repository: FakeSwapsRepository(swap: swap));
      expect(
        find.descendant(
          of: find.byKey(const Key('swap_partial_confirmation')),
          matching: find.text(text),
        ),
        findsOneWidget,
      );
    }

    testWidgets('requester confirmed handover, helper pending',
        (tester) async {
      final swap = _swap(
        status: SwapStatus.accepted,
        role: SwapRole.requester,
        confirmations: const SwapConfirmationState(handover: ['requester']),
      );
      await expectBanner(
          tester, swap, 'أكّدتَ التسليم — بانتظار تأكيد الطرف الآخر');
    });

    testWidgets('helper sees the requester waiting on them', (tester) async {
      final swap = _swap(
        status: SwapStatus.accepted,
        role: SwapRole.helper,
        confirmations: const SwapConfirmationState(handover: ['requester']),
      );
      await expectBanner(
          tester, swap, 'أكّد الطرف الآخر التسليم — بانتظار تأكيدك');
    });

    testWidgets('helper confirmed handover, requester pending',
        (tester) async {
      final swap = _swap(
        status: SwapStatus.accepted,
        role: SwapRole.helper,
        confirmations: const SwapConfirmationState(handover: ['helper']),
      );
      await expectBanner(
          tester, swap, 'أكّدتَ التسليم — بانتظار تأكيد الطرف الآخر');
    });

    testWidgets('requester confirmed fulfillment, helper pending',
        (tester) async {
      final swap = _swap(
        status: SwapStatus.active,
        role: SwapRole.requester,
        confirmations: const SwapConfirmationState(
          handover: ['requester', 'helper'],
          fulfillment: ['requester'],
        ),
      );
      await expectBanner(
          tester, swap, 'أكّدتَ الإنجاز — بانتظار تأكيد الطرف الآخر');
    });

    testWidgets('helper confirmed fulfillment, requester pending',
        (tester) async {
      final swap = _swap(
        status: SwapStatus.active,
        role: SwapRole.helper,
        confirmations: const SwapConfirmationState(
          handover: ['requester', 'helper'],
          fulfillment: ['helper'],
        ),
      );
      await expectBanner(
          tester, swap, 'أكّدتَ الإنجاز — بانتظار تأكيد الطرف الآخر');
    });

    testWidgets('no banner before anyone confirms', (tester) async {
      await pump(
        tester,
        repository: FakeSwapsRepository(
          swap: _swap(status: SwapStatus.accepted, role: SwapRole.requester),
        ),
      );
      expect(find.byKey(const Key('swap_partial_confirmation')), findsNothing);
      expect(find.text('مقبول — بانتظار التسليم'), findsOneWidget);
    });
  });
}
