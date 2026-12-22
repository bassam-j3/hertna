import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:haretna_mobile/core/router/app_router.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  List<Override> buildOverrides() {
    final posts = FakePostsRepository();
    final swaps = FakeSwapsRepository();
    return [
      authOverride(),
      postsOverride(posts),
      neighborhoodsOverride(posts),
      swapsOverride(swaps),
    ];
  }

  Widget buildApp(ProviderContainer container) {
    return UncontrolledProviderScope(
      container: container,
      child: Consumer(
        builder: (context, ref, _) {
          final router = ref.watch(appRouterProvider);
          return MaterialApp.router(
            title: 'حارتنا - Haretna',
            debugShowCheckedModeBanner: false,
            theme: AppTheme.lightTheme,
            routerConfig: router,
          );
        },
      ),
    );
  }

  testWidgets('authenticated app lands on the shell and switches branches',
      (tester) async {
    useTallSurface(tester);
    final container = ProviderContainer(overrides: buildOverrides());
    addTearDown(container.dispose);

    await tester.pumpWidget(buildApp(container));
    await tester.pumpAndSettle();

    expect(find.text('حارتنا'), findsWidgets);
    for (final label in const ['الرئيسية', 'الخريطة', 'إضافة', 'مبادلاتي', 'حسابي']) {
      expect(find.text(label), findsOneWidget, reason: label);
    }

    await tester.tap(find.text('الخريطة'));
    await tester.pumpAndSettle();
    expect(find.text('استكشاف الأحياء'), findsOneWidget);
    expect(find.textContaining('دمشق'), findsNothing);

    await tester.tap(find.text('مبادلاتي'));
    await tester.pumpAndSettle();
    expect(find.text('التبادلات'), findsOneWidget);
    expect(find.textContaining('المعارات النشطة'), findsNothing);
    expect(find.textContaining('نقاط الثقة'), findsNothing);

    await tester.tap(find.text('حسابي'));
    await tester.pumpAndSettle();
    expect(find.text('السمعة الموثّقة'), findsOneWidget);
  });

  testWidgets('add button opens the structured REQUEST sheet', (tester) async {
    useTallSurface(tester);
    final container = ProviderContainer(overrides: buildOverrides());
    addTearDown(container.dispose);

    await tester.pumpWidget(buildApp(container));
    await tester.pumpAndSettle();

    await tester.tap(find.text('إضافة'));
    await tester.pumpAndSettle();

    expect(find.text('طلب مساعدة جديد'), findsOneWidget);
    expect(find.text('إعارة مجانية'), findsNothing);
    expect(find.text('نشر في نطاق 4 كم'), findsNothing);
  });
}
