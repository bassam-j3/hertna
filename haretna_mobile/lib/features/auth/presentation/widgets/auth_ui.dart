import 'package:flutter/material.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/haretna_logo.dart';

/// Branded building blocks shared by the login, activation, recovery,
/// credentials-setup and sessions screens. Theme-aware (light + dark).

/// Safe area with a centred form column, so a form does not stretch across a
/// wide screen.
class AuthBody extends StatelessWidget {
  final Widget child;

  const AuthBody({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 500),
          child: child,
        ),
      ),
    );
  }
}

enum AuthTone { neutral, info, success, error, warning }

/// Inline message strip with an icon.
class AuthNotice extends StatelessWidget {
  final String text;
  final AuthTone tone;
  final IconData? icon;
  final EdgeInsetsGeometry margin;
  final Widget? action;

  const AuthNotice({
    super.key,
    required this.text,
    this.tone = AuthTone.neutral,
    this.icon,
    this.margin = const EdgeInsets.only(bottom: 16),
    this.action,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final (Color bg, Color fg, IconData defaultIcon) = switch (tone) {
      AuthTone.neutral => (c.surfaceLow, c.textSecondary, Icons.info_outline),
      AuthTone.info => (c.primarySurface, c.textPrimary, Icons.info_outline),
      AuthTone.success => (
          c.primarySurface,
          c.textPrimary,
          Icons.check_circle_outline,
        ),
      AuthTone.error => (
          c.errorContainer,
          c.onErrorContainer,
          Icons.error_outline
        ),
      AuthTone.warning => (
          c.urgentHeroBg,
          c.urgentHeroTitle,
          Icons.wifi_off_rounded
        ),
    };
    final iconColor =
        tone == AuthTone.neutral || tone == AuthTone.info ? c.primary : fg;
    return Container(
      width: double.infinity,
      margin: margin,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(14),
        border: tone == AuthTone.neutral
            ? Border.all(
                color: context.isDarkMode
                    ? c.border
                    : c.border.withValues(alpha: 0.5),
              )
            : null,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(icon ?? defaultIcon, size: 20, color: iconColor),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  text,
                  style: TextStyle(fontSize: 12.5, height: 1.6, color: fg),
                ),
              ),
            ],
          ),
          if (action != null) action!,
        ],
      ),
    );
  }
}

/// Rounded surface used to group a form.
class AuthCard extends StatelessWidget {
  final Widget child;

  const AuthCard({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(16, 18, 16, 18),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color:
              context.isDarkMode ? c.border : c.border.withValues(alpha: 0.45),
        ),
        boxShadow: context.isDarkMode
            ? null
            : [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.04),
                  blurRadius: 16,
                  offset: const Offset(0, 4),
                ),
              ],
      ),
      child: child,
    );
  }
}

/// Header for the secondary auth screens: emblem + title + instructions.
///
/// The text sits on a solid tint in the primary text colour: an earlier banner
/// used one light green for both text and background and looked empty.
class AuthHeader extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;

  /// Optional second paragraph, shown with an info icon.
  final String? note;

  const AuthHeader({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    this.note,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 18),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: c.primarySurface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color:
              context.isDarkMode ? c.border : c.border.withValues(alpha: 0.45),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const HaretnaLogo.emblem(size: 44),
              const Spacer(),
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: c.card,
                  borderRadius: BorderRadius.circular(12),
                ),
                alignment: Alignment.center,
                child: Icon(icon, color: c.primary, size: 22),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            title,
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w800,
              color: c.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            subtitle,
            style: TextStyle(
              fontSize: 14,
              height: 1.65,
              color: c.textPrimary,
            ),
          ),
          if (note != null) ...[
            const SizedBox(height: 10),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Icon(
                    Icons.info_outline_rounded,
                    size: 18,
                    color: c.primary,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    note!,
                    style: TextStyle(
                      fontSize: 13,
                      height: 1.6,
                      color: c.textPrimary,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Small "or" divider between primary and alternate auth paths.
class AuthDivider extends StatelessWidget {
  final String label;

  const AuthDivider({super.key, required this.label});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Row(
        children: [
          Expanded(child: Divider(color: c.border)),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Text(
              label,
              style: TextStyle(fontSize: 12, color: c.textMuted),
            ),
          ),
          Expanded(child: Divider(color: c.border)),
        ],
      ),
    );
  }
}
