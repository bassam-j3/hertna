import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Leaves a secondary screen: pops back to the previous screen when one is on
/// the stack (the normal `context.push` case), otherwise — opened through a
/// deep link, a notification or `context.go` — goes to [fallback] instead of
/// closing the app. Signed-out screens pass `/login`.
void leaveSecondaryScreen(BuildContext context, {String fallback = '/home'}) {
  final router = GoRouter.maybeOf(context);
  if (router == null) {
    // Hosted outside the app router (widget previews/tests).
    Navigator.maybePop(context);
    return;
  }
  if (context.canPop()) {
    context.pop();
  } else {
    context.go(fallback);
  }
}

/// AppBar leading button for detail/secondary routes.
class AppBackButton extends StatelessWidget {
  final String fallback;

  const AppBackButton({super.key, this.fallback = '/home'});

  @override
  Widget build(BuildContext context) {
    return IconButton(
      key: const Key('app_back_button'),
      tooltip: 'رجوع',
      icon: const BackButtonIcon(),
      onPressed: () => leaveSecondaryScreen(context, fallback: fallback),
    );
  }
}

/// Makes the Android system Back gesture behave like [AppBackButton]: a
/// normal pop when there is a previous screen, [fallback] when the screen is the
/// root of the stack.
class SecondaryRouteScope extends StatelessWidget {
  final Widget child;
  final String fallback;

  const SecondaryRouteScope({
    super.key,
    required this.child,
    this.fallback = '/home',
  });

  @override
  Widget build(BuildContext context) {
    final canPop =
        GoRouter.maybeOf(context)?.canPop() ?? Navigator.of(context).canPop();
    return PopScope(
      canPop: canPop,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        if (GoRouter.maybeOf(context) != null) context.go(fallback);
      },
      child: child,
    );
  }
}
