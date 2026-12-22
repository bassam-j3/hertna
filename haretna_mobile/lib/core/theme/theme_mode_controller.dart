import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../storage/app_preferences.dart';

/// App appearance: follow the system, or force light/dark.
///
/// Starts at [ThemeMode.system]; `main()` awaits [restore] before the first
/// frame so a saved choice applies without a flash. [setMode] persists.
class ThemeModeController extends StateNotifier<ThemeMode> {
  ThemeModeController(this._store) : super(ThemeMode.system);

  static const String storageKey = 'ui_theme_mode';

  final PreferencesStore _store;

  Future<void> restore() async {
    try {
      final saved = await _store.getString(storageKey);
      final mode = _decode(saved);
      if (mounted && mode != null) state = mode;
    } catch (_) {
      // Preferences unavailable: keep following the system.
    }
  }

  Future<void> setMode(ThemeMode mode) async {
    state = mode;
    try {
      await _store.setString(storageKey, mode.name);
    } catch (_) {
      // Best effort: the choice still applies for this run.
    }
  }

  static ThemeMode? _decode(String? value) {
    for (final mode in ThemeMode.values) {
      if (mode.name == value) return mode;
    }
    return null;
  }
}

final themeModeProvider =
    StateNotifierProvider<ThemeModeController, ThemeMode>(
  (ref) => ThemeModeController(ref.watch(preferencesStoreProvider)),
);
