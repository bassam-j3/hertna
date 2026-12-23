import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/presentation/controllers/auth_controller.dart';
import '../../features/auth/presentation/controllers/auth_state.dart';
import '../../features/auth/presentation/screens/activation_screen.dart';
import '../../features/auth/presentation/screens/credentials_setup_screen.dart';
import '../../features/auth/presentation/screens/login_screen.dart';
import '../../features/auth/presentation/screens/recovery_screen.dart';
import '../../features/auth/presentation/screens/sessions_screen.dart';
import '../../features/auth/presentation/screens/signup_screen.dart';
import '../../features/auth/presentation/screens/splash_screen.dart';
import '../../features/home/presentation/screens/home_screen.dart';
import '../../features/home/presentation/screens/main_shell_screen.dart';
import '../../features/initiatives/presentation/screens/initiative_detail_screen.dart';
import '../../features/initiatives/presentation/screens/initiatives_screen.dart';
import '../../features/map/presentation/screens/map_screen.dart';
import '../../features/notifications/presentation/screens/notifications_screen.dart';
import '../../features/posts/presentation/screens/post_detail_screen.dart';
import '../../features/profile/presentation/screens/profile_screen.dart';
import '../../features/swaps/presentation/screens/dispute_screen.dart';
import '../../features/swaps/presentation/screens/my_swaps_screen.dart';
import '../../features/swaps/presentation/screens/swap_detail_screen.dart';
import '../../shared/widgets/back_navigation.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  // read + listen, never watch: watching would rebuild the GoRouter (back at
  // /splash, re-running the session check) on every auth state change.
  //
  // Only the status matters for redirects. Notifying on every change (a cleared
  // message, a submit flag) refreshes the router, which can re-open a screen
  // that is being popped at that moment.
  final authNotifier =
      ValueNotifier<AuthStatus>(ref.read(authControllerProvider).status);
  ref.listen<AuthState>(authControllerProvider, (_, next) {
    authNotifier.value = next.status;
  });
  ref.onDispose(authNotifier.dispose);

  // Signed-out entry points: a signed-in user is sent on to /home.
  bool isPublicOnly(String location) {
    return location == '/login' ||
        location == '/activate' ||
        location == '/signup';
  }

  // Account recovery / phone change: reachable signed out (from login) AND
  // signed in (pushed from Profile 'استعادة الحساب أو تغيير الهاتف').
  bool isRecovery(String location) {
    return location == '/recover' || location.startsWith('/recovery-setup');
  }

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: authNotifier,
    redirect: (BuildContext context, GoRouterState state) {
      final authState = AuthState(status: authNotifier.value);
      final location = state.matchedLocation;
      final isSplash = location == '/splash';

      if (authState.status == AuthStatus.initializing) {
        return isSplash ? null : '/splash';
      }

      if (!authState.isAuthenticated) {
        // Splash only waits for the session check; once it settles as
        // unauthenticated (e.g. fresh install) it must move on to login.
        return isPublicOnly(location) || isRecovery(location)
            ? null
            : '/login';
      }

      if (isSplash || isPublicOnly(location)) {
        return '/home';
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (context, state) => const SplashScreen(),
      ),
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: '/activate',
        builder: (context, state) => const ActivationScreen(),
      ),
      GoRoute(
        path: '/signup',
        builder: (context, state) => const SignupScreen(),
      ),
      GoRoute(
        path: '/recover',
        builder: (context, state) => const RecoveryScreen(),
      ),
      GoRoute(
        path: '/recovery-setup',
        builder: (context, state) {
          final mode = state.uri.queryParameters['mode'];
          return CredentialsSetupScreen(phoneChange: mode == 'phone-change');
        },
      ),
      GoRoute(
        path: '/notifications',
        builder: (context, state) =>
            const SecondaryRouteScope(child: NotificationsScreen()),
      ),
      GoRoute(
        path: '/sessions',
        builder: (context, state) =>
            const SecondaryRouteScope(child: SessionsScreen()),
      ),
      GoRoute(
        path: '/posts/:id',
        builder: (context, state) =>
            SecondaryRouteScope(
              child: PostDetailScreen(postId: state.pathParameters['id']!),
            ),
      ),
      GoRoute(
        path: '/initiatives',
        builder: (context, state) =>
            const SecondaryRouteScope(child: InitiativesScreen()),
      ),
      GoRoute(
        path: '/initiatives/:id',
        builder: (context, state) => SecondaryRouteScope(
          child: InitiativeDetailScreen(
            initiativeId: state.pathParameters['id']!,
          ),
        ),
      ),
      GoRoute(
        path: '/exchanges/:id',
        builder: (context, state) =>
            SecondaryRouteScope(
              child: SwapDetailScreen(swapId: state.pathParameters['id']!),
            ),
      ),
      GoRoute(
        path: '/disputes/:id',
        builder: (context, state) =>
            SecondaryRouteScope(
              child: DisputeScreen(caseId: state.pathParameters['id']!),
            ),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return MainShellScreen(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/home',
                builder: (context, state) => const HomeScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/map',
                builder: (context, state) => const MapScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/swaps',
                builder: (context, state) => const MySwapsScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/profile',
                builder: (context, state) => const ProfileScreen(),
              ),
            ],
          ),
        ],
      ),
    ],
  );
});
