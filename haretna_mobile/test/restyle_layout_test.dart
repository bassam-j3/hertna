import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/activation_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/credentials_setup_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/login_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/recovery_screen.dart';
import 'package:haretna_mobile/features/auth/presentation/screens/sessions_screen.dart';
import 'package:haretna_mobile/features/map/presentation/map_tiles.dart';
import 'package:haretna_mobile/features/map/presentation/screens/map_screen.dart';
import 'package:haretna_mobile/features/posts/domain/entities/neighborhood.dart';
import 'package:haretna_mobile/features/profile/presentation/screens/profile_screen.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/my_swaps_screen.dart';
import 'package:haretna_mobile/features/swaps/presentation/screens/swap_detail_screen.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

/// Small phone (360x690 logical) with large text (1.3x), in light and dark:
/// the restyled exchanges, swap detail and profile screens must lay out
/// without RenderFlex overflows or other exceptions.

const _pendingSwap = SwapSnapshot(
  id: 's1',
  title: 'تبادل بانتظار الشروط مع عنوان طويل نسبياً لاختبار الالتفاف',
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
    assistanceKind: AssistanceKind.loan,
    returnRequired: true,
    conditions: '',
  ),
  proposedTerms: null,
  confirmationState: SwapConfirmationState(
    handover: ['requester', 'helper'],
    fulfillment: ['requester'],
  ),
  caseHold: true,
  allowedActions: {SwapAction.fulfillment},
  termsHistory: [],
);

const _mappedNeighborhood = Neighborhood(
  id: 'n1',
  city: 'مدينة الاختبار',
  name: 'حي الاختبار',
  slug: 'test-neighborhood',
  centroidLat: 33.4975,
  centroidLng: 36.2985,
);

void _useSmallPhone(WidgetTester tester) {
  tester.view.physicalSize = const Size(360, 690);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(() {
    tester.view.resetPhysicalSize();
    tester.view.resetDevicePixelRatio();
  });
}

Widget _app({
  required Widget child,
  required ThemeMode mode,
  List<Override> overrides = const [],
}) {
  return ProviderScope(
    overrides: overrides,
    child: MaterialApp(
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: mode,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(
          textScaler: const TextScaler.linear(1.3),
        ),
        child: child!,
      ),
      home: child,
    ),
  );
}

/// Scrolls every scrollable to its end so lazily built rows are laid out too.
Future<void> _scrollThrough(WidgetTester tester) async {
  final scrollables = find.byType(Scrollable);
  for (var i = 0; i < 12; i++) {
    if (scrollables.evaluate().isEmpty) break;
    await tester.drag(scrollables.first, const Offset(0, -400));
    await tester.pumpAndSettle();
  }
}

void main() {
  setUpAll(configureTestFonts);

  for (final mode in const [ThemeMode.light, ThemeMode.dark]) {
    final name = mode == ThemeMode.dark ? 'dark' : 'light';

    testWidgets('my swaps fits 360x690 @1.3x ($name)', (tester) async {
      _useSmallPhone(tester);
      final swaps = FakeSwapsRepository();
      await tester.pumpWidget(
        _app(
          mode: mode,
          child: const MySwapsScreen(),
          overrides: [authOverride(), swapsOverride(swaps)],
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text(sampleSwap.displayTitle), findsOneWidget);

      await _scrollThrough(tester);
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('ما أساعد به'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    for (final swap in [sampleSwap, _pendingSwap, _activeSwap, completedSwap]) {
      testWidgets('swap detail ${swap.status.code} fits 360x690 @1.3x ($name)',
          (tester) async {
        _useSmallPhone(tester);
        final swaps = FakeSwapsRepository(swap: swap);
        await tester.pumpWidget(
          _app(
            mode: mode,
            child: SwapDetailScreen(swapId: swap.id),
            overrides: [
              authOverride(),
              swapsOverride(swaps),
              swapDetailOverride(swaps),
            ],
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.text(swap.status.label), findsOneWidget);

        await _scrollThrough(tester);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('map fits 360x690 @1.3x ($name)', (tester) async {
      _useSmallPhone(tester);
      final posts = FakePostsRepository(
        posts: const [samplePost, anonymousPost],
        neighborhoods: const [_mappedNeighborhood],
      );
      await tester.pumpWidget(
        _app(
          mode: mode,
          child: const MapScreen(),
          overrides: [
            authOverride(),
            postsOverride(posts),
            neighborhoodsOverride(posts),
            mapTileLayersProvider.overrideWithValue(const []),
          ],
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byKey(const Key('map_filter_panel')), findsOneWidget);
      // Short map area: the filter panel starts collapsed so markers show.
      expect(find.byKey(const Key('map_filters')), findsNothing);

      await tester.tap(find.byKey(const Key('map_filters_toggle')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('map_filters')), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.tap(find.byKey(const Key('map_filters_toggle')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('map_filters')), findsNothing);

      await tester.tap(find.byKey(const Key('map_marker_n1')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('map_preview_card')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    final authScreens = <String, Widget Function()>{
      'login': () => const LoginScreen(),
      'activation': () => const ActivationScreen(),
      'recovery': () => const RecoveryScreen(),
      'credentials setup': () => const CredentialsSetupScreen(),
      'sessions': () => const SessionsScreen(),
    };
    authScreens.forEach((label, build) {
      testWidgets('$label fits 360x690 @1.3x ($name)', (tester) async {
        _useSmallPhone(tester);
        await tester.pumpWidget(
          _app(
            mode: mode,
            child: build(),
            overrides: [
              authOverride(
                state: label == 'sessions'
                    ? null
                    : unauthenticatedState(
                        error: 'رقم الهاتف أو كلمة المرور غير صحيحة',
                      ),
              ),
            ],
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await _scrollThrough(tester);
        expect(tester.takeException(), isNull);
      });
    });

    testWidgets('profile fits 360x690 @1.3x ($name)', (tester) async {
      _useSmallPhone(tester);
      await tester.pumpWidget(
        _app(
          mode: mode,
          child: const ProfileScreen(),
          overrides: [authOverride()],
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      await _scrollThrough(tester);
      expect(tester.takeException(), isNull);
      expect(find.text('المظهر'), findsOneWidget);
    });
  }
}
