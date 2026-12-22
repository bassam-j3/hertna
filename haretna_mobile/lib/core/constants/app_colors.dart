import 'package:flutter/material.dart';

/// Stitch design system palette for Haretna.
///
/// Source of truth: the Stitch project "Haretna Community Aid Hub"
/// (Material 3, light mode, custom color #2e7d32, roundness 8).
/// Mirrored from the exported design HTML in docs/stitch_design_clean.
class AppColors {
  AppColors._();

  // ── Primary brand palette (Haretna green) ────────────────────────────
  static const Color primary = Color(0xFF2E7D32);          // primary-app brand green
  static const Color primaryDeep = Color(0xFF0D631B);      // dark green for text/icon accents
  static const Color primaryContainer = Color(0xFF2E7D32); // selected chip / pill background
  static const Color onPrimaryContainer = Color(0xFFCBFFC2);
  static const Color primaryLight = Color(0xFF88D982);     // primary-fixed-dim
  static const Color primarySurface = Color(0xFFCBFFC2);   // light green tint surface
  static const Color primaryTint = Color(0xFF1B6D24);      // surface-tint / success

  // ── Secondary & Accents (warm amber/orange) ──────────────────────────
  static const Color accent = Color(0xFFFC820C);           // secondary-container / urgent orange
  static const Color accentOnContainer = Color(0xFF5E2C00);
  static const Color secondary = Color(0xFF954A00);        // deep orange-brown
  static const Color urgent = Color(0xFFFC820C);

  // ── Neutral palette (Material 3 olive-tinted surfaces) ───────────────
  static const Color background = Color(0xFFF7FBF0);
  static const Color surface = Color(0xFFF7FBF0);
  static const Color surfaceLowest = Color(0xFFFFFFFF);    // cards
  static const Color surfaceLow = Color(0xFFF1F5EB);
  static const Color surfaceContainer = Color(0xFFEBEFE5);
  static const Color surfaceHigh = Color(0xFFE5EADF);
  static const Color surfaceHighest = Color(0xFFE0E4DA);
  static const Color surfaceVariant = Color(0xFFE0E4DA);

  static const Color textPrimary = Color(0xFF181D17);      // on-surface
  static const Color textSecondary = Color(0xFF40493D);    // on-surface-variant
  static const Color textMuted = Color(0xFF707A6C);        // outline
  static const Color border = Color(0xFFBFCABA);           // outline-variant
  static const Color borderStrong = Color(0xFF707A6C);     // outline

  // ── Semantic status colors ───────────────────────────────────────────
  static const Color success = Color(0xFF1B6D24);
  static const Color error = Color(0xFFBA1A1A);
  static const Color errorContainer = Color(0xFFFFDAD6);
  static const Color onErrorContainer = Color(0xFF93000A);
  static const Color warning = Color(0xFFFC820C);
  static const Color info = Color(0xFF2E7D32);

  // ── Special Stitch surfaces ──────────────────────────────────────────
  static const Color urgentHeroBg = Color(0xFFFFF3E0);     // urgent support banner
  static const Color urgentHeroTitle = Color(0xFF954A00);
  static const Color urgentCardBg = Color(0xFFFFF8F6);     // urgent request card
  static const Color giftCardBg = Color(0xFFFFF9F2);       // gift card tint

  // ── Brand identity (sampled from the official Haretna logo) ──────────
  static const Color brandGreen = Color(0xFF2E7D32);       // logo circle/strokes
  static const Color brandGold = Color(0xFFD89A31);        // logo house/handshake
  static const Color brandGoldLight = Color(0xFFE8B04A);   // gold on dark surfaces

  // ── Dark palette (Stitch dark Home/Add/Exchanges) ────────────────────
  // NOTE: the light constants above are compile-time and do not adapt to
  // dark mode. Screens should read `context.haretna` (HaretnaColors) instead.
  static const Color darkBackground = Color(0xFF0E1711);   // page background
  static const Color darkSurface = Color(0xFF19261C);      // cards, app bar, nav bar
  static const Color darkSurfaceLow = Color(0xFF131D16);   // inputs, sunken areas
  static const Color darkSurfaceContainer = Color(0xFF1E2D22);
  static const Color darkSurfaceHigh = Color(0xFF2A3D2E);  // borders, hover, chips
  static const Color darkPrimary = Color(0xFF88D982);      // green text/icons on dark
  static const Color darkPrimaryContainer = Color(0xFF0D631B); // active pill / tabs
  static const Color darkPrimarySurface = Color(0xFF173A1F);   // green tint surface
  static const Color darkTextPrimary = Color(0xFFF1F5F9);
  static const Color darkTextSecondary = Color(0xFFCBD5E1);
  static const Color darkTextMuted = Color(0xFF8FA095);
  static const Color darkBorderStrong = Color(0xFF4A5E4E);
  static const Color darkSecondary = Color(0xFFFFB786);    // secondary-fixed-dim
  static const Color darkError = Color(0xFFFFB4AB);
  static const Color darkErrorContainer = Color(0xFF93000A);
  static const Color darkOnErrorContainer = Color(0xFFFFDAD6);
  static const Color darkUrgentHeroBg = Color(0xFF2A1B12); // Stitch dark urgent banner
  static const Color darkUrgentCardBg = Color(0xFF221710);
  static const Color darkGiftCardBg = Color(0xFF211D13);
}
