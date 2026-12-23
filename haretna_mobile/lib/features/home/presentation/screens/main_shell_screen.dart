import 'dart:async';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../auth/presentation/widgets/verification_gate.dart';
import '../../../posts/presentation/widgets/create_request_sheet.dart';

/// Bottom navigation shell matching the Stitch "Haretna App" / v2 design:
/// surface/90 blurred bar with rounded top corners, a filled green pill for
/// the active tab and a raised circular green "إضافة" CTA in the centre.
/// Colours come from `context.haretna`, so the bar follows light/dark mode.
///
/// System Back never closes the app by surprise: from another tab it returns
/// to Home, and on Home it must be pressed twice within [exitWindow].
class MainShellScreen extends ConsumerStatefulWidget {
  final StatefulNavigationShell navigationShell;

  const MainShellScreen({
    super.key,
    required this.navigationShell,
  });

  static const Duration exitWindow = Duration(seconds: 2);

  @override
  ConsumerState<MainShellScreen> createState() => _MainShellScreenState();
}

class _MainShellScreenState extends ConsumerState<MainShellScreen> {
  StatefulNavigationShell get navigationShell => widget.navigationShell;

  static const _profileBranch = 3;

  /// Running while a second Back press would exit.
  Timer? _exitTimer;

  void _onSystemBack(bool didPop, Object? _) {
    if (didPop) return;
    final messenger = ScaffoldMessenger.of(context)..hideCurrentSnackBar();
    if (navigationShell.currentIndex != 0) {
      _exitTimer?.cancel();
      navigationShell.goBranch(0);
      return;
    }
    if (_exitTimer?.isActive ?? false) {
      _exitTimer!.cancel();
      SystemNavigator.pop();
      return;
    }
    _exitTimer = Timer(MainShellScreen.exitWindow, () {});
    messenger.showSnackBar(
      const SnackBar(
        content: Text('اضغط مرة أخرى للخروج من التطبيق'),
        duration: MainShellScreen.exitWindow,
      ),
    );
  }

  @override
  void dispose() {
    _exitTimer?.cancel();
    super.dispose();
  }

  void _onTap(BuildContext context, int index) {
    _exitTimer?.cancel();
    if (index == 2) {
      // Add request button.
      if (ensureVerified(context, ref)) CreateRequestSheet.show(context);
      return;
    }

    // Map index 3 to branch 2, index 4 to branch 3
    final branchIndex = index > 2 ? index - 1 : index;
    // The tab stays mounted, so its numbers (ratings received meanwhile)
    // would otherwise be those of the last sign-in.
    if (branchIndex == _profileBranch) {
      ref.read(authControllerProvider.notifier).refreshUser();
    }
    navigationShell.goBranch(
      branchIndex,
      initialLocation: branchIndex == navigationShell.currentIndex,
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    // Current branch index
    final currentIndex = navigationShell.currentIndex;
    // Map branch index to bottom bar index
    final activeIndex = currentIndex >= 2 ? currentIndex + 1 : currentIndex;

    final scaffold = Scaffold(
      body: navigationShell,
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(
                alpha: context.isDarkMode ? 0.35 : 0.06,
              ),
              blurRadius: 12,
              offset: const Offset(0, -4),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
            child: Container(
              decoration: BoxDecoration(
                color: c.navBar.withValues(alpha: 0.92),
                border: Border(
                  top: BorderSide(
                    color: context.isDarkMode
                        ? c.border
                        : c.border.withValues(alpha: 0.4),
                  ),
                ),
              ),
              child: SafeArea(
                top: false,
                child: SizedBox(
                  height: 76,
                  child: Row(
                    children: [
                      Expanded(
                        child: _NavItem(
                          icon: Icons.home_rounded,
                          outlineIcon: Icons.home_outlined,
                          label: 'الرئيسية',
                          isActive: activeIndex == 0,
                          onTap: () => _onTap(context, 0),
                        ),
                      ),
                      Expanded(
                        child: _NavItem(
                          icon: Icons.map_rounded,
                          outlineIcon: Icons.map_outlined,
                          label: 'الخريطة',
                          isActive: activeIndex == 1,
                          onTap: () => _onTap(context, 1),
                        ),
                      ),
                      Expanded(
                        child: _AddButton(onTap: () => _onTap(context, 2)),
                      ),
                      Expanded(
                        child: _NavItem(
                          icon: Icons.swap_horiz_rounded,
                          outlineIcon: Icons.swap_horiz,
                          label: 'مبادلاتي',
                          isActive: activeIndex == 3,
                          onTap: () => _onTap(context, 3),
                        ),
                      ),
                      Expanded(
                        child: _NavItem(
                          icon: Icons.person_rounded,
                          outlineIcon: Icons.person_outline,
                          label: 'حسابي',
                          isActive: activeIndex == 4,
                          onTap: () => _onTap(context, 4),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: _onSystemBack,
      child: scaffold,
    );
  }
}

/// Tab: filled icon inside a green pill when active, outline icon otherwise.
class _NavItem extends StatelessWidget {
  final IconData icon;
  final IconData outlineIcon;
  final String label;
  final bool isActive;
  final VoidCallback onTap;

  const _NavItem({
    required this.icon,
    required this.outlineIcon,
    required this.label,
    required this.isActive,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final color = isActive ? c.navActiveFg : c.navInactive;

    return Semantics(
      button: true,
      selected: isActive,
      child: GestureDetector(
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: SizedBox(
          width: double.infinity,
          child: Center(
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              curve: Curves.easeOut,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: isActive ? c.navActiveBg : Colors.transparent,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(isActive ? icon : outlineIcon, color: color, size: 24),
                  const SizedBox(height: 2),
                  Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.visible,
                    softWrap: false,
                    style: TextStyle(
                      fontSize: 12,
                      height: 1.3,
                      fontWeight: isActive ? FontWeight.w700 : FontWeight.w500,
                      color: color,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Raised circular green CTA in the centre of the bar ("إضافة").
class _AddButton extends StatelessWidget {
  final VoidCallback onTap;

  const _AddButton({required this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;

    return Semantics(
      button: true,
      child: GestureDetector(
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: SizedBox(
          width: double.infinity,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: c.primaryFill,
                  shape: BoxShape.circle,
                  border: Border.all(color: c.navBar, width: 3),
                  boxShadow: [
                    BoxShadow(
                      color: c.primaryFill.withValues(alpha: 0.35),
                      blurRadius: 10,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: Icon(
                  Icons.add_rounded,
                  size: 30,
                  color: c.onPrimaryFill,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                'إضافة',
                style: TextStyle(
                  fontSize: 12,
                  height: 1.3,
                  fontWeight: FontWeight.w700,
                  color: c.primary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
