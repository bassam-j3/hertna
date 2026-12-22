import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../constants/app_colors.dart';
import 'haretna_colors.dart';

export 'haretna_colors.dart';

/// Stitch design system theme for Haretna.
///
/// Material 3, green (#2e7d32) tonal palette with the logo gold as tertiary,
/// roundness 8/12. Light tokens come from the Stitch light screens (Home Feed
/// v2, Add Request v2, Exchanges v2, App shell); dark tokens from the Stitch
/// dark Home/Add/Exchanges screens. Arabic typography uses Cairo, bundled in
/// `assets/fonts/` so google_fonts never fetches it at runtime.
///
/// Screens read theme-aware colours through `context.haretna`
/// ([HaretnaColors]); `AppColors.*` constants are light-only.
class AppTheme {
  AppTheme._();

  // Stitch roundness scale: chips/pills are fully rounded, cards are 12dp
  static const double radiusCard = 12;
  static const double radiusInput = 8;
  static const double radiusPill = 999;

  static ThemeData get lightTheme => _build(
        brightness: Brightness.light,
        c: HaretnaColors.light,
        scheme: const ColorScheme.light(
          primary: AppColors.primary,
          onPrimary: Colors.white,
          primaryContainer: AppColors.primaryContainer,
          onPrimaryContainer: AppColors.onPrimaryContainer,
          secondary: AppColors.secondary,
          onSecondary: Colors.white,
          secondaryContainer: AppColors.accent,
          onSecondaryContainer: AppColors.accentOnContainer,
          tertiary: AppColors.brandGold,
          onTertiary: Colors.white,
          surface: AppColors.surface,
          surfaceContainerLowest: AppColors.surfaceLowest,
          surfaceContainerLow: AppColors.surfaceLow,
          surfaceContainer: AppColors.surfaceContainer,
          surfaceContainerHigh: AppColors.surfaceHigh,
          surfaceContainerHighest: AppColors.surfaceHighest,
          onSurface: AppColors.textPrimary,
          onSurfaceVariant: AppColors.textSecondary,
          outline: AppColors.borderStrong,
          outlineVariant: AppColors.border,
          error: AppColors.error,
          onError: Colors.white,
          errorContainer: AppColors.errorContainer,
          onErrorContainer: AppColors.onErrorContainer,
          inverseSurface: Color(0xFF2D322B),
          onInverseSurface: Color(0xFFEEF2E8),
          inversePrimary: AppColors.primaryLight,
          surfaceTint: AppColors.primaryTint,
        ),
      );

  static ThemeData get darkTheme => _build(
        brightness: Brightness.dark,
        c: HaretnaColors.dark,
        scheme: const ColorScheme.dark(
          primary: AppColors.darkPrimary,
          onPrimary: Color(0xFF00390A),
          primaryContainer: AppColors.darkPrimaryContainer,
          onPrimaryContainer: AppColors.darkTextPrimary,
          secondary: AppColors.darkSecondary,
          onSecondary: Color(0xFF502400),
          secondaryContainer: AppColors.accent,
          onSecondaryContainer: Color(0xFF301400),
          tertiary: AppColors.brandGoldLight,
          onTertiary: Color(0xFF3F2A00),
          surface: AppColors.darkBackground,
          surfaceContainerLowest: Color(0xFF0A120D),
          surfaceContainerLow: AppColors.darkSurfaceLow,
          surfaceContainer: AppColors.darkSurface,
          surfaceContainerHigh: AppColors.darkSurfaceContainer,
          surfaceContainerHighest: AppColors.darkSurfaceHigh,
          onSurface: AppColors.darkTextPrimary,
          onSurfaceVariant: AppColors.darkTextSecondary,
          outline: AppColors.darkBorderStrong,
          outlineVariant: AppColors.darkSurfaceHigh,
          error: AppColors.darkError,
          onError: Color(0xFF690005),
          errorContainer: AppColors.darkErrorContainer,
          onErrorContainer: AppColors.darkOnErrorContainer,
          inverseSurface: Color(0xFFE0E4DA),
          onInverseSurface: Color(0xFF2D322B),
          inversePrimary: AppColors.primary,
          surfaceTint: AppColors.darkPrimary,
        ),
      );

  static TextTheme _textTheme(TextTheme base, HaretnaColors c) {
    return GoogleFonts.cairoTextTheme(base).copyWith(
      displayLarge: GoogleFonts.cairo(
        fontSize: 32,
        fontWeight: FontWeight.bold,
        color: c.textPrimary,
      ),
      displayMedium: GoogleFonts.cairo(
        fontSize: 28,
        fontWeight: FontWeight.bold,
        color: c.textPrimary,
      ),
      headlineMedium: GoogleFonts.cairo(
        fontSize: 24,
        fontWeight: FontWeight.bold,
        color: c.textPrimary,
      ),
      titleLarge: GoogleFonts.cairo(
        fontSize: 20,
        fontWeight: FontWeight.w700,
        color: c.textPrimary,
      ),
      titleMedium: GoogleFonts.cairo(
        fontSize: 18,
        fontWeight: FontWeight.w600,
        color: c.textPrimary,
      ),
      bodyLarge: GoogleFonts.cairo(
        fontSize: 16,
        fontWeight: FontWeight.normal,
        color: c.textPrimary,
      ),
      bodyMedium: GoogleFonts.cairo(
        fontSize: 14,
        fontWeight: FontWeight.normal,
        color: c.textSecondary,
      ),
      bodySmall: GoogleFonts.cairo(
        fontSize: 12,
        fontWeight: FontWeight.normal,
        color: c.textSecondary,
      ),
      labelLarge: GoogleFonts.cairo(
        fontSize: 14,
        fontWeight: FontWeight.w600,
        color: c.onPrimaryFill,
      ),
      labelMedium: GoogleFonts.cairo(
        fontSize: 12,
        fontWeight: FontWeight.w500,
        color: c.textSecondary,
      ),
    );
  }

  static ThemeData _build({
    required Brightness brightness,
    required HaretnaColors c,
    required ColorScheme scheme,
  }) {
    final base = brightness == Brightness.dark
        ? ThemeData.dark(useMaterial3: true)
        : ThemeData.light(useMaterial3: true);
    final isDark = brightness == Brightness.dark;

    return base.copyWith(
      colorScheme: scheme,
      extensions: <ThemeExtension<dynamic>>[c],
      scaffoldBackgroundColor: c.background,
      canvasColor: c.background,
      textTheme: _textTheme(base.textTheme, c),
      iconTheme: IconThemeData(color: c.textSecondary),
      appBarTheme: AppBarTheme(
        backgroundColor: c.surface,
        foregroundColor: c.textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        surfaceTintColor: Colors.transparent,
        shadowColor: Colors.black.withValues(alpha: isDark ? 0.3 : 0.05),
        titleTextStyle: GoogleFonts.cairo(
          fontSize: 18,
          fontWeight: FontWeight.bold,
          color: c.textPrimary,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark ? c.surfaceLow : Colors.white,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusInput),
          borderSide: BorderSide(color: c.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusInput),
          borderSide: BorderSide(color: c.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusInput),
          borderSide: BorderSide(color: c.primary, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusInput),
          borderSide: BorderSide(color: c.error),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusInput),
          borderSide: BorderSide(color: c.error, width: 1.5),
        ),
        hintStyle: GoogleFonts.cairo(
          color: c.textMuted,
          fontSize: 14,
        ),
        labelStyle: GoogleFonts.cairo(
          color: c.textSecondary,
          fontSize: 14,
          fontWeight: FontWeight.w500,
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: c.primaryFill,
          foregroundColor: c.onPrimaryFill,
          minimumSize: const Size.fromHeight(50),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusCard),
          ),
          elevation: 0,
          textStyle: GoogleFonts.cairo(
            fontSize: 16,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: c.primaryFill,
          foregroundColor: c.onPrimaryFill,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusCard),
          ),
          textStyle: GoogleFonts.cairo(
            fontSize: 15,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: c.primary,
          minimumSize: const Size.fromHeight(50),
          side: BorderSide(color: c.primary, width: 1.5),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusCard),
          ),
          textStyle: GoogleFonts.cairo(
            fontSize: 16,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: c.primary,
          textStyle: GoogleFonts.cairo(
            fontSize: 14,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          textStyle: WidgetStatePropertyAll(
            GoogleFonts.cairo(fontSize: 13, fontWeight: FontWeight.w600),
          ),
          backgroundColor: WidgetStateProperty.resolveWith(
            (s) => s.contains(WidgetState.selected)
                ? c.primaryContainer
                : Colors.transparent,
          ),
          foregroundColor: WidgetStateProperty.resolveWith(
            (s) => s.contains(WidgetState.selected)
                ? c.onPrimaryContainer
                : c.textSecondary,
          ),
          side: WidgetStatePropertyAll(BorderSide(color: c.border)),
        ),
      ),
      cardTheme: CardThemeData(
        color: c.surfaceLowest,
        elevation: isDark ? 0 : 1,
        shadowColor: Colors.black.withValues(alpha: 0.04),
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(radiusCard),
          side: BorderSide(
            color: isDark ? c.border : c.border.withValues(alpha: 0.3),
          ),
        ),
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      ),
      listTileTheme: ListTileThemeData(
        iconColor: c.textSecondary,
        textColor: c.textPrimary,
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: c.surfaceLowest,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: c.surfaceLowest,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(radiusCard + 4),
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: c.primaryFill,
        foregroundColor: c.onPrimaryFill,
        shape: const CircleBorder(),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: isDark ? AppColors.darkSurfaceHigh : AppColors.textPrimary,
        contentTextStyle: GoogleFonts.cairo(
          fontWeight: FontWeight.w600,
          color: isDark ? c.textPrimary : Colors.white,
        ),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(radiusCard)),
        behavior: SnackBarBehavior.floating,
      ),
      dividerTheme: DividerThemeData(
        color: isDark ? c.border : c.border.withValues(alpha: 0.3),
        thickness: 1,
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: c.primary,
        unselectedLabelColor: c.textSecondary,
        indicatorColor: c.primary,
        dividerColor: Colors.transparent,
        labelStyle: GoogleFonts.cairo(fontSize: 14, fontWeight: FontWeight.w700),
        unselectedLabelStyle: GoogleFonts.cairo(fontSize: 14, fontWeight: FontWeight.w500),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: c.primary,
      ),
    );
  }
}
