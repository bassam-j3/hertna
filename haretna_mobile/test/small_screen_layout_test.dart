import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/features/home/presentation/screens/home_screen.dart';
import 'package:haretna_mobile/features/notifications/data/repositories/notifications_repository_impl.dart';
import 'package:haretna_mobile/features/notifications/domain/entities/notification_item.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/screens/post_detail_screen.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/create_request_sheet.dart';
import 'package:haretna_mobile/features/posts/presentation/widgets/post_card.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

/// Small phone (360x690 logical) with a 1.3 text scale, in Arabic RTL,
/// light and dark: Home, the add-request sheet and post detail must lay out
/// without any RenderFlex overflow or other framework exception.
void main() {
  setUpAll(configureTestFonts);

  void useSmallPhone(WidgetTester tester) {
    tester.view.physicalSize = const Size(360, 690);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });
  }

  const longPost = Post(
    id: 'p-long',
    title:
        'طلب مساعدة طويل جداً لنقل خزانة خشبية كبيرة من الطابق الرابع إلى الشارع',
    description:
        'نحتاج شابين للمساعدة في حمل خزانة كبيرة على الدرج، والعمل يستغرق نصف ساعة تقريباً بعد صلاة العصر.',
    category: 'TRANSPORT',
    urgent: true,
    location: '',
    isAnonymous: false,
    user: PostAuthor(id: 'u3', name: 'جار باسم طويل جداً للاختبار هنا'),
    neighborhood: PublicNeighborhood(
      id: 'n1',
      city: 'مدينة الاختبار',
      name: 'حي الاختبار ذو الاسم الطويل جداً',
      slug: 'test',
    ),
    distanceBand: DistanceBand.sameNeighborhood,
  );

  Widget smallApp({
    required ThemeMode mode,
    required Widget child,
    required FakePostsRepository posts,
  }) {
    return ProviderScope(
      overrides: [
        authOverride(),
        postsOverride(posts),
        neighborhoodsOverride(posts),
        postsRepositoryProvider.overrideWithValue(posts),
        swapsRepositoryProvider.overrideWithValue(FakeSwapsRepository()),
        notificationsRepositoryProvider.overrideWithValue(
          FakeNotificationsRepository(
            items: [
              NotificationItem(
                id: 'n-1',
                title: 'New application',
                message: 'A helper applied to your request.',
                type: 'SWAP_APPLICATION_CREATED',
                isRead: false,
                createdAt: DateTime(2026, 1, 1),
              ),
            ],
          ),
        ),
      ],
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        darkTheme: AppTheme.darkTheme,
        themeMode: mode,
        locale: const Locale('ar', 'SY'),
        supportedLocales: const [Locale('ar', 'SY')],
        localizationsDelegates: const [
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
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

  for (final mode in const [ThemeMode.light, ThemeMode.dark]) {
    final name = mode == ThemeMode.light ? 'light' : 'dark';

    testWidgets('home fits a small phone at 1.3x text ($name)', (tester) async {
      useSmallPhone(tester);
      final posts = FakePostsRepository(
        posts: const [longPost, samplePost, anonymousPost],
      );
      await tester.pumpWidget(
        smallApp(mode: mode, posts: posts, child: const HomeScreen()),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.byType(PostCard), findsWidgets);
      expect(
        Directionality.of(tester.element(find.byType(HomeScreen))),
        TextDirection.rtl,
      );
      // Unread badge derived from the loaded notifications.
      final badge = tester.widget<Badge>(
        find.byKey(const Key('home_notifications_badge')),
      );
      expect(badge.isLabelVisible, isTrue);

      // Selecting filters re-lays out the bar (reset button appears).
      await tester.ensureVisible(find.text('بعيد'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('بعيد'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('لا توجد طلبات مطابقة حاليًا.'), findsOneWidget);

      await tester.drag(find.byType(Scrollable).last, const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets('add-request sheet fits a small phone at 1.3x text ($name)',
        (tester) async {
      useSmallPhone(tester);
      final posts = FakePostsRepository();
      await tester.pumpWidget(
        smallApp(
          mode: mode,
          posts: posts,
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
      expect(tester.takeException(), isNull);
      expect(find.byKey(const Key('request_photo')), findsOneWidget);

      // Inline validation: empty title blocks submission.
      await tester.tap(find.text('نشر الطلب'));
      await tester.pumpAndSettle();
      expect(find.text('أدخل عنوان الطلب'), findsOneWidget);
      expect(posts.createCount, 0);
      expect(tester.takeException(), isNull);

      // Ordinary request: chip category + urgency are sent, no photo.
      await tester.enterText(
        find.byKey(const Key('request_title')),
        'أحتاج سلماً',
      );
      await tester.ensureVisible(find.text('أثاث'));
      await tester.tap(find.text('أثاث'));
      await tester.ensureVisible(find.byKey(const Key('urgency_urgent')));
      await tester.tap(find.byKey(const Key('urgency_urgent')));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      // Anonymous mode: structured template only, no photo picker.
      await tester.ensureVisible(find.byKey(const Key('anonymous_switch')));
      await tester.tap(find.byKey(const Key('anonymous_switch')));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byKey(const Key('request_photo')), findsNothing);
      expect(find.byKey(const Key('request_title')), findsNothing);
      await tester.ensureVisible(find.byKey(const Key('quantity_increase')));
      await tester.tap(find.byKey(const Key('quantity_increase')));
      await tester.pumpAndSettle();
      expect(find.textContaining('الكمية 2'), findsOneWidget);

      await tester.tap(find.text('نشر الطلب'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(posts.createCount, 1);
      expect(posts.lastIsAnonymous, isTrue);
      expect(posts.lastAnonymousQuantity, 2);
      expect(posts.lastUrgent, isTrue);
      expect(posts.lastImage, isNull);
      expect(posts.uploadCount, 0);
    });

    testWidgets('post detail fits a small phone at 1.3x text ($name)',
        (tester) async {
      useSmallPhone(tester);
      final posts = FakePostsRepository(posts: const [longPost]);
      await tester.pumpWidget(
        smallApp(
          mode: mode,
          posts: posts,
          child: const PostDetailScreen(postId: 'p-long'),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.scrollUntilVisible(
        find.text('تقديم عرض مساعدة'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
    });
  }

  testWidgets('ordinary request sends the chosen category chip',
      (tester) async {
    useTallSurface(tester);
    final posts = FakePostsRepository();
    await tester.pumpWidget(
      smallApp(
        mode: ThemeMode.light,
        posts: posts,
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

    await tester.enterText(find.byKey(const Key('request_title')), 'سلم');
    await tester.tap(find.text('أثاث'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('نشر الطلب'));
    await tester.pumpAndSettle();

    expect(posts.createCount, 1);
    expect(posts.lastIsAnonymous, isFalse);
    expect(posts.lastTitle, 'سلم');
    expect(posts.lastCategory, NeedCategory.furniture.label);
    expect(posts.lastUrgent, isFalse);
    expect(posts.lastImage, isNull);
    expect(posts.uploadCount, 0);
  });
}
