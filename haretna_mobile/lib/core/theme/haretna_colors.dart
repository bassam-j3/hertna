import 'package:flutter/material.dart';

import '../constants/app_colors.dart';

/// Theme-aware Haretna semantic colours.
///
/// `AppColors.*` constants are light-only. Widgets that must look right in
/// both light and dark mode read these instead:
///
/// ```dart
/// final c = context.haretna;
/// Container(color: c.card, child: Text('…', style: TextStyle(color: c.textPrimary)));
/// ```
///
/// Field names mirror the `AppColors` names they replace, so migrating a
/// screen is mostly `AppColors.x` → `context.haretna.x` (drop `const`).
@immutable
class HaretnaColors extends ThemeExtension<HaretnaColors> {
  const HaretnaColors({
    required this.background,
    required this.surface,
    required this.surfaceLowest,
    required this.surfaceLow,
    required this.surfaceContainer,
    required this.surfaceHigh,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
    required this.border,
    required this.borderStrong,
    required this.primary,
    required this.primaryFill,
    required this.onPrimaryFill,
    required this.primaryDeep,
    required this.primaryContainer,
    required this.onPrimaryContainer,
    required this.primarySurface,
    required this.accent,
    required this.accentOnContainer,
    required this.secondary,
    required this.brandGold,
    required this.success,
    required this.error,
    required this.errorContainer,
    required this.onErrorContainer,
    required this.warning,
    required this.urgentHeroBg,
    required this.urgentHeroTitle,
    required this.urgentCardBg,
    required this.giftCardBg,
    required this.navBar,
    required this.navActiveBg,
    required this.navActiveFg,
    required this.navInactive,
  });

  /// Page/scaffold background.
  final Color background;

  /// App bar / top-level surface.
  final Color surface;

  /// Cards (white in light mode).
  final Color surfaceLowest;
  final Color surfaceLow;
  final Color surfaceContainer;
  final Color surfaceHigh;

  final Color textPrimary;
  final Color textSecondary;
  final Color textMuted;
  final Color border;
  final Color borderStrong;

  /// Green for text, icons, outlines (readable on [background]/[surface]).
  final Color primary;

  /// Green for filled buttons/FABs; pair with [onPrimaryFill].
  final Color primaryFill;
  final Color onPrimaryFill;

  /// Deeper green accent for emphasized text.
  final Color primaryDeep;
  final Color primaryContainer;
  final Color onPrimaryContainer;

  /// Light green tint for banners/chips backgrounds.
  final Color primarySurface;

  /// Urgent orange.
  final Color accent;
  final Color accentOnContainer;
  final Color secondary;
  final Color brandGold;

  final Color success;
  final Color error;
  final Color errorContainer;
  final Color onErrorContainer;
  final Color warning;

  final Color urgentHeroBg;
  final Color urgentHeroTitle;
  final Color urgentCardBg;
  final Color giftCardBg;

  /// Bottom navigation bar.
  final Color navBar;
  final Color navActiveBg;
  final Color navActiveFg;
  final Color navInactive;

  /// Card alias for readability.
  Color get card => surfaceLowest;

  static const HaretnaColors light = HaretnaColors(
    background: AppColors.background,
    surface: AppColors.surface,
    surfaceLowest: AppColors.surfaceLowest,
    surfaceLow: AppColors.surfaceLow,
    surfaceContainer: AppColors.surfaceContainer,
    surfaceHigh: AppColors.surfaceHigh,
    textPrimary: AppColors.textPrimary,
    textSecondary: AppColors.textSecondary,
    textMuted: AppColors.textMuted,
    border: AppColors.border,
    borderStrong: AppColors.borderStrong,
    primary: AppColors.primary,
    primaryFill: AppColors.primary,
    onPrimaryFill: Colors.white,
    primaryDeep: AppColors.primaryDeep,
    primaryContainer: AppColors.primaryContainer,
    onPrimaryContainer: AppColors.onPrimaryContainer,
    primarySurface: AppColors.primarySurface,
    accent: AppColors.accent,
    accentOnContainer: AppColors.accentOnContainer,
    secondary: AppColors.secondary,
    brandGold: AppColors.brandGold,
    success: AppColors.success,
    error: AppColors.error,
    errorContainer: AppColors.errorContainer,
    onErrorContainer: AppColors.onErrorContainer,
    warning: AppColors.warning,
    urgentHeroBg: AppColors.urgentHeroBg,
    urgentHeroTitle: AppColors.urgentHeroTitle,
    urgentCardBg: AppColors.urgentCardBg,
    giftCardBg: AppColors.giftCardBg,
    navBar: AppColors.surface,
    navActiveBg: AppColors.primaryContainer,
    navActiveFg: AppColors.onPrimaryContainer,
    navInactive: AppColors.textSecondary,
  );

  static const HaretnaColors dark = HaretnaColors(
    background: AppColors.darkBackground,
    surface: AppColors.darkSurface,
    surfaceLowest: AppColors.darkSurface,
    surfaceLow: AppColors.darkSurfaceLow,
    surfaceContainer: AppColors.darkSurfaceContainer,
    surfaceHigh: AppColors.darkSurfaceHigh,
    textPrimary: AppColors.darkTextPrimary,
    textSecondary: AppColors.darkTextSecondary,
    textMuted: AppColors.darkTextMuted,
    border: AppColors.darkSurfaceHigh,
    borderStrong: AppColors.darkBorderStrong,
    primary: AppColors.darkPrimary,
    primaryFill: AppColors.brandGreen,
    onPrimaryFill: Colors.white,
    primaryDeep: AppColors.darkPrimary,
    primaryContainer: AppColors.darkPrimaryContainer,
    onPrimaryContainer: AppColors.darkTextPrimary,
    primarySurface: AppColors.darkPrimarySurface,
    accent: AppColors.accent,
    accentOnContainer: Color(0xFF301400),
    secondary: AppColors.darkSecondary,
    brandGold: AppColors.brandGoldLight,
    success: AppColors.darkPrimary,
    error: AppColors.darkError,
    errorContainer: AppColors.darkErrorContainer,
    onErrorContainer: AppColors.darkOnErrorContainer,
    warning: AppColors.accent,
    urgentHeroBg: AppColors.darkUrgentHeroBg,
    urgentHeroTitle: AppColors.darkSecondary,
    urgentCardBg: AppColors.darkUrgentCardBg,
    giftCardBg: AppColors.darkGiftCardBg,
    navBar: AppColors.darkSurface,
    navActiveBg: AppColors.darkPrimaryContainer,
    navActiveFg: AppColors.darkTextPrimary,
    navInactive: AppColors.darkTextSecondary,
  );

  @override
  HaretnaColors copyWith({
    Color? background,
    Color? surface,
    Color? surfaceLowest,
    Color? surfaceLow,
    Color? surfaceContainer,
    Color? surfaceHigh,
    Color? textPrimary,
    Color? textSecondary,
    Color? textMuted,
    Color? border,
    Color? borderStrong,
    Color? primary,
    Color? primaryFill,
    Color? onPrimaryFill,
    Color? primaryDeep,
    Color? primaryContainer,
    Color? onPrimaryContainer,
    Color? primarySurface,
    Color? accent,
    Color? accentOnContainer,
    Color? secondary,
    Color? brandGold,
    Color? success,
    Color? error,
    Color? errorContainer,
    Color? onErrorContainer,
    Color? warning,
    Color? urgentHeroBg,
    Color? urgentHeroTitle,
    Color? urgentCardBg,
    Color? giftCardBg,
    Color? navBar,
    Color? navActiveBg,
    Color? navActiveFg,
    Color? navInactive,
  }) {
    return HaretnaColors(
      background: background ?? this.background,
      surface: surface ?? this.surface,
      surfaceLowest: surfaceLowest ?? this.surfaceLowest,
      surfaceLow: surfaceLow ?? this.surfaceLow,
      surfaceContainer: surfaceContainer ?? this.surfaceContainer,
      surfaceHigh: surfaceHigh ?? this.surfaceHigh,
      textPrimary: textPrimary ?? this.textPrimary,
      textSecondary: textSecondary ?? this.textSecondary,
      textMuted: textMuted ?? this.textMuted,
      border: border ?? this.border,
      borderStrong: borderStrong ?? this.borderStrong,
      primary: primary ?? this.primary,
      primaryFill: primaryFill ?? this.primaryFill,
      onPrimaryFill: onPrimaryFill ?? this.onPrimaryFill,
      primaryDeep: primaryDeep ?? this.primaryDeep,
      primaryContainer: primaryContainer ?? this.primaryContainer,
      onPrimaryContainer: onPrimaryContainer ?? this.onPrimaryContainer,
      primarySurface: primarySurface ?? this.primarySurface,
      accent: accent ?? this.accent,
      accentOnContainer: accentOnContainer ?? this.accentOnContainer,
      secondary: secondary ?? this.secondary,
      brandGold: brandGold ?? this.brandGold,
      success: success ?? this.success,
      error: error ?? this.error,
      errorContainer: errorContainer ?? this.errorContainer,
      onErrorContainer: onErrorContainer ?? this.onErrorContainer,
      warning: warning ?? this.warning,
      urgentHeroBg: urgentHeroBg ?? this.urgentHeroBg,
      urgentHeroTitle: urgentHeroTitle ?? this.urgentHeroTitle,
      urgentCardBg: urgentCardBg ?? this.urgentCardBg,
      giftCardBg: giftCardBg ?? this.giftCardBg,
      navBar: navBar ?? this.navBar,
      navActiveBg: navActiveBg ?? this.navActiveBg,
      navActiveFg: navActiveFg ?? this.navActiveFg,
      navInactive: navInactive ?? this.navInactive,
    );
  }

  @override
  HaretnaColors lerp(ThemeExtension<HaretnaColors>? other, double t) {
    if (other is! HaretnaColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return HaretnaColors(
      background: l(background, other.background),
      surface: l(surface, other.surface),
      surfaceLowest: l(surfaceLowest, other.surfaceLowest),
      surfaceLow: l(surfaceLow, other.surfaceLow),
      surfaceContainer: l(surfaceContainer, other.surfaceContainer),
      surfaceHigh: l(surfaceHigh, other.surfaceHigh),
      textPrimary: l(textPrimary, other.textPrimary),
      textSecondary: l(textSecondary, other.textSecondary),
      textMuted: l(textMuted, other.textMuted),
      border: l(border, other.border),
      borderStrong: l(borderStrong, other.borderStrong),
      primary: l(primary, other.primary),
      primaryFill: l(primaryFill, other.primaryFill),
      onPrimaryFill: l(onPrimaryFill, other.onPrimaryFill),
      primaryDeep: l(primaryDeep, other.primaryDeep),
      primaryContainer: l(primaryContainer, other.primaryContainer),
      onPrimaryContainer: l(onPrimaryContainer, other.onPrimaryContainer),
      primarySurface: l(primarySurface, other.primarySurface),
      accent: l(accent, other.accent),
      accentOnContainer: l(accentOnContainer, other.accentOnContainer),
      secondary: l(secondary, other.secondary),
      brandGold: l(brandGold, other.brandGold),
      success: l(success, other.success),
      error: l(error, other.error),
      errorContainer: l(errorContainer, other.errorContainer),
      onErrorContainer: l(onErrorContainer, other.onErrorContainer),
      warning: l(warning, other.warning),
      urgentHeroBg: l(urgentHeroBg, other.urgentHeroBg),
      urgentHeroTitle: l(urgentHeroTitle, other.urgentHeroTitle),
      urgentCardBg: l(urgentCardBg, other.urgentCardBg),
      giftCardBg: l(giftCardBg, other.giftCardBg),
      navBar: l(navBar, other.navBar),
      navActiveBg: l(navActiveBg, other.navActiveBg),
      navActiveFg: l(navActiveFg, other.navActiveFg),
      navInactive: l(navInactive, other.navInactive),
    );
  }
}

extension HaretnaColorsContext on BuildContext {
  /// Theme-aware Haretna colours. Falls back to the light palette when the
  /// ambient theme was not built by `AppTheme` (e.g. a bare test MaterialApp).
  HaretnaColors get haretna =>
      Theme.of(this).extension<HaretnaColors>() ??
      (Theme.of(this).brightness == Brightness.dark
          ? HaretnaColors.dark
          : HaretnaColors.light);

  bool get isDarkMode => Theme.of(this).brightness == Brightness.dark;
}
