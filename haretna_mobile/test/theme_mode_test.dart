import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/storage/app_preferences.dart';
import 'package:haretna_mobile/core/theme/app_theme.dart';
import 'package:haretna_mobile/core/theme/theme_mode_controller.dart';
import 'package:haretna_mobile/main.dart';

import 'fakes/fake_repositories.dart';
import 'helpers.dart';

class InMemoryPreferencesStore implements PreferencesStore {
  final Map<String, String> values;

  InMemoryPreferencesStore([Map<String, String>? initial])
      : values = {...?initial};

  @override
  Future<String?> getString(String key) async => values[key];

  @override
  Future<void> setString(String key, String value) async {
    values[key] = value;
  }
}

void main() {
  setUpAll(configureTestFonts);

  ProviderContainer buildContainer(InMemoryPreferencesStore store) {
    final posts = FakePostsRepository();
    return ProviderContainer(overrides: [
      preferencesStoreProvider.overrideWithValue(store),
      authOverride(),
      postsOverride(posts),
      neighborhoodsOverride(posts),
      swapsOverride(FakeSwapsRepository()),
    ]);
  }

  testWidgets('profile appearance switch persists and drives MaterialApp',
      (tester) async {
    useTallSurface(tester);
    final store = InMemoryPreferencesStore();
    final container = buildContainer(store);
    addTearDown(container.dispose);

    await tester.pumpWidget(UncontrolledProviderScope(
      container: container,
      child: const HaretnaApp(),
    ));
    await tester.pumpAndSettle();

    MaterialApp app() => tester.widget<MaterialApp>(find.byType(MaterialApp));
    expect(app().themeMode, ThemeMode.system);
    expect(app().darkTheme, isNotNull);

    await tester.tap(find.text('حسابي'));
    await tester.pumpAndSettle();
    expect(find.text('المظهر'), findsOneWidget);

    await tester.tap(find.text('داكن'));
    await tester.pumpAndSettle();
    expect(app().themeMode, ThemeMode.dark);
    expect(store.values[ThemeModeController.storageKey], 'dark');
    final context = tester.element(find.text('المظهر'));
    expect(Theme.of(context).brightness, Brightness.dark);
    expect(context.haretna.background, HaretnaColors.dark.background);

    await tester.tap(find.text('فاتح'));
    await tester.pumpAndSettle();
    expect(app().themeMode, ThemeMode.light);
    expect(store.values[ThemeModeController.storageKey], 'light');
    expect(
      Theme.of(tester.element(find.text('المظهر'))).brightness,
      Brightness.light,
    );
  });

  test('restore applies the saved mode and ignores unknown values', () async {
    final saved = ProviderContainer(overrides: [
      preferencesStoreProvider.overrideWithValue(
        InMemoryPreferencesStore({ThemeModeController.storageKey: 'dark'}),
      ),
    ]);
    addTearDown(saved.dispose);
    await saved.read(themeModeProvider.notifier).restore();
    expect(saved.read(themeModeProvider), ThemeMode.dark);

    final garbage = ProviderContainer(overrides: [
      preferencesStoreProvider.overrideWithValue(
        InMemoryPreferencesStore({ThemeModeController.storageKey: 'neon'}),
      ),
    ]);
    addTearDown(garbage.dispose);
    await garbage.read(themeModeProvider.notifier).restore();
    expect(garbage.read(themeModeProvider), ThemeMode.system);
  });
}
