import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:haretna_mobile/features/posts/presentation/controllers/posts_controller.dart';
import 'package:haretna_mobile/features/swaps/presentation/controllers/swap_detail_controller.dart';
import 'package:haretna_mobile/features/swaps/presentation/controllers/swaps_controller.dart';
import 'package:haretna_mobile/features/swaps/presentation/controllers/dispute_controller.dart';

import 'fakes/fake_repositories.dart';

void configureTestFonts() {
  GoogleFonts.config.allowRuntimeFetching = false;
}

void useTallSurface(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(() {
    tester.view.resetPhysicalSize();
    tester.view.resetDevicePixelRatio();
  });
}

/// Pumps the real app router (splash → redirect → shell) over [container].
Future<void> pumpRouterApp(
  WidgetTester tester,
  ProviderContainer container,
) async {
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: Consumer(
        builder: (context, ref, _) => MaterialApp.router(
          theme: AppTheme.lightTheme,
          routerConfig: ref.watch(appRouterProvider),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Widget testApp({
  required Widget child,
  List<Override> overrides = const [],
}) {
  return ProviderScope(
    overrides: overrides,
    child: MaterialApp(
      theme: AppTheme.lightTheme,
      home: child,
    ),
  );
}

Override authOverride({AuthState? state, FakeAuthRepository? repository}) {
  return authControllerProvider.overrideWith(
    (ref) => FakeAuthController(
      ref,
      state ?? authenticatedState(),
      repository: repository,
      skipSessionCheck: true,
    ),
  );
}

Override postsOverride(FakePostsRepository repository) {
  return postsControllerProvider.overrideWith(
    (ref) => PostsController(repository),
  );
}

Override neighborhoodsOverride(FakePostsRepository repository) {
  return neighborhoodsProvider.overrideWith(
    (ref) async => repository.neighborhoods,
  );
}

Override swapsOverride(FakeSwapsRepository repository) {
  return swapsControllerProvider.overrideWith((ref) {
    final controller = SwapsController(repository: repository);
    controller.loadMySwaps();
    return controller;
  });
}

Override swapDetailOverride(FakeSwapsRepository repository) {
  return swapDetailControllerProvider.overrideWith((ref, swapId) {
    final controller = SwapDetailController(
      repository: repository,
      swapId: swapId,
      onListChanged: () {},
    );
    controller.load();
    return controller;
  });
}

Override disputeOverride(FakeSwapsRepository repository) {
  return disputeControllerProvider.overrideWith((ref, caseId) {
    final controller = DisputeController(
      repository: repository,
      caseId: caseId,
    );
    controller.load();
    return controller;
  });
}
