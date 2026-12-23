import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/haretna_logo.dart';
import '../../../../shared/widgets/haretna_notice.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../../../shared/widgets/haretna_state_view.dart';
import '../../../auth/domain/entities/user.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../auth/presentation/widgets/verification_gate.dart';
import '../../../notifications/presentation/controllers/notifications_controller.dart';
import '../../../posts/domain/entities/neighborhood.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import '../../../posts/presentation/controllers/posts_state.dart';
import '../../../posts/presentation/widgets/create_request_sheet.dart';
import '../../../posts/presentation/widgets/feed_filters_bar.dart';
import '../../../posts/presentation/widgets/neighborhood_picker.dart';
import '../../../posts/presentation/widgets/post_card.dart';

/// Stitch v2 Home feed: emblem + "حارتنا" header with the viewer's
/// neighborhood pill and a notifications bell (unread badge), the shared
/// search/filter bar, and the request feed with pull-to-refresh.
///
/// The bell's unread badge stays live: the notifications list is re-read
/// when Home is on top again (back from another tab or a pushed route), when
/// the app returns to the foreground, on pull-to-refresh, and every
/// [notificationPollInterval] while the app is in the foreground with a live
/// session. The poll stops in the background, on logout and on dispose.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  /// Light foreground poll of the notifications list for the bell badge.
  static const Duration notificationPollInterval = Duration(seconds: 30);

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  final _scrollController = ScrollController();

  Timer? _notificationPoll;
  late final AppLifecycleListener _lifecycle;
  GoRouter? _router;
  bool _homeOnTop = true;
  bool _foreground = true;

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(_onScroll);
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    _foreground = lifecycle == null || lifecycle == AppLifecycleState.resumed;
    _lifecycle = AppLifecycleListener(onStateChange: _onLifecycleChanged);
    _startNotificationPoll();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Home lives in a StatefulShellRoute branch, so it stays mounted while
    // another tab or a pushed route (notifications, post detail...) covers
    // it. Watch the router to know when it is on top again.
    final router = GoRouter.maybeOf(context);
    if (!identical(router, _router)) {
      _router?.routerDelegate.removeListener(_onRouteChanged);
      _router = router;
      router?.routerDelegate.addListener(_onRouteChanged);
      _homeOnTop = _isHomeOnTop();
    }
  }

  bool _isHomeOnTop() {
    final router = _router;
    if (router == null) return true;
    try {
      return router.routerDelegate.state.matchedLocation == '/home';
    } catch (_) {
      return false;
    }
  }

  void _onRouteChanged() {
    final onTop = _isHomeOnTop();
    final returned = onTop && !_homeOnTop;
    _homeOnTop = onTop;
    if (returned) _syncNotifications();
  }

  void _onLifecycleChanged(AppLifecycleState lifecycle) {
    switch (lifecycle) {
      case AppLifecycleState.resumed:
        if (_foreground) return;
        _foreground = true;
        _syncNotifications();
        _startNotificationPoll();
      case AppLifecycleState.hidden:
      case AppLifecycleState.paused:
      case AppLifecycleState.detached:
        _foreground = false;
        _stopNotificationPoll();
      case AppLifecycleState.inactive:
        break;
    }
  }

  /// True only for a live, online, signed-in session in the foreground.
  bool get _canSyncNotifications {
    if (!mounted || !_foreground) return false;
    final auth = ref.read(authControllerProvider);
    return auth.isAuthenticated && !auth.isOffline;
  }

  Future<void> _syncNotifications() async {
    if (!_canSyncNotifications) return;
    // The committee's decision opens the actions without a new sign-in.
    final waiting = isUnverified(ref.read(authControllerProvider).user);
    await Future.wait([
      ref.read(notificationsControllerProvider.notifier).sync(),
      if (waiting) ref.read(authControllerProvider.notifier).refreshUser(),
    ]);
  }

  void _startNotificationPoll() {
    _stopNotificationPoll();
    if (!_canSyncNotifications) return;
    _notificationPoll = Timer.periodic(
      HomeScreen.notificationPollInterval,
      (_) => _syncNotifications(),
    );
  }

  void _stopNotificationPoll() {
    _notificationPoll?.cancel();
    _notificationPoll = null;
  }

  Future<void> _onPullToRefresh() async {
    await Future.wait([
      ref.read(postsControllerProvider.notifier).refresh(),
      _syncNotifications(),
    ]);
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    final position = _scrollController.position;
    if (position.pixels >= position.maxScrollExtent - 240) {
      ref.read(postsControllerProvider.notifier).loadMore();
    }
  }

  @override
  void dispose() {
    _stopNotificationPoll();
    _lifecycle.dispose();
    _router?.routerDelegate.removeListener(_onRouteChanged);
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Logout, session expiry or offline mode stop the poll; a live session
    // (e.g. the next account after a switch) starts it again.
    ref.listen<bool>(
      authControllerProvider.select((s) => s.isAuthenticated && !s.isOffline),
      (_, live) => live ? _startNotificationPoll() : _stopNotificationPoll(),
    );
    final auth = ref.watch(authControllerProvider);
    final state = ref.watch(postsControllerProvider);
    final unread = ref.watch(
      notificationsControllerProvider.select((s) => s.unreadCount),
    );
    final user = auth.user;
    final c = context.haretna;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 64,
        titleSpacing: 16,
        title: Row(
          children: [
            const HaretnaLogo.emblem(size: 34),
            const SizedBox(width: 8),
            Text(
              'حارتنا',
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: c.primary,
              ),
            ),
            const SizedBox(width: 10),
            Flexible(
              child: _NeighborhoodPill(
                label: _placeName(state, user),
                onTap: () => _switchNeighborhood(state),
              ),
            ),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsetsDirectional.only(end: 8),
            child: IconButton(
              key: const Key('home_notifications'),
              tooltip: 'الإشعارات',
              onPressed: () => context.push('/notifications'),
              icon: Badge(
                key: const Key('home_notifications_badge'),
                isLabelVisible: unread > 0,
                backgroundColor: c.accent,
                textColor: Colors.white,
                label: Text(unread > 99 ? '99+' : '$unread'),
                child: Icon(
                  unread > 0
                      ? Icons.notifications_rounded
                      : Icons.notifications_none_rounded,
                  color: unread > 0 ? c.primary : c.textSecondary,
                ),
              ),
            ),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            if (auth.isOffline)
              const HaretnaNotice(
                icon: Icons.wifi_off_rounded,
                tone: HaretnaTone.urgent,
                margin: EdgeInsets.fromLTRB(16, 10, 16, 0),
                text:
                    'وضع غير متصل: العرض من الذاكرة، والإجراءات المحمية معطّلة.',
              ),
            const VerificationBanner(
              margin: EdgeInsets.fromLTRB(16, 10, 16, 0),
            ),
            const _InitiativesEntry(),
            const FeedFiltersBar(
              key: Key('home_filters'),
              searchFieldKey: Key('home_search'),
              neighborhoodFieldKey: Key('home_neighborhood'),
              showScopeToggle: true,
            ),
            Divider(height: 1, color: c.border.withValues(alpha: 0.6)),
            Expanded(
              child: RefreshIndicator(
                color: c.primary,
                onRefresh: _onPullToRefresh,
                child: _buildFeed(state),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Name of the neighborhood the feed is seen from.
  String _placeName(PostsState state, User? user) {
    final own = user?.neighborhood ?? 'حي غير محدد';
    if (state.originNeighborhoodId == user?.neighborhoodId) return own;
    final rows = ref.watch(neighborhoodsProvider).valueOrNull;
    for (final row in rows ?? const <Neighborhood>[]) {
      if (row.id == state.originNeighborhoodId) return row.name;
    }
    return own;
  }

  Future<void> _switchNeighborhood(PostsState state) async {
    final picked = await NeighborhoodPickerSheet.show(
      context,
      selectedId: state.selectedNeighborhoodId,
      allLabel: allNeighborhoodsLabel,
    );
    if (picked == null || !mounted) return;
    ref
        .read(postsControllerProvider.notifier)
        .switchNeighborhood(picked.isEmpty ? null : picked);
  }

  Widget _buildFeed(PostsState state) {
    final posts = state.visiblePosts;
    if (state.isLoading && state.posts.isEmpty) {
      return const _FeedSkeleton();
    }
    if (state.status == PostsStatus.error && state.posts.isEmpty) {
      return HaretnaStateView(
        icon: Icons.wifi_off_rounded,
        isError: true,
        title: 'تعذر تحميل الطلبات',
        message: state.errorMessage ?? 'تعذر تحميل الطلبات.',
        actionLabel: 'إعادة المحاولة',
        actionIcon: Icons.refresh_rounded,
        onAction: () =>
            ref.read(postsControllerProvider.notifier).loadFirstPage(),
      );
    }
    if (posts.isEmpty &&
        state.isMine &&
        state.searchQuery.isEmpty &&
        state.selectedCategory == null) {
      return HaretnaStateView(
        key: const Key('mine_empty'),
        icon: Icons.post_add_rounded,
        title: 'لم تنشر أي طلب بعد.',
        message: 'طلباتك المفتوحة والمطابَقة والمكتملة تظهر هنا.',
        actionLabel: 'أضف طلب مساعدة',
        actionIcon: Icons.add_rounded,
        actionKey: const Key('mine_empty_add'),
        onAction: () {
          if (ensureVerified(context, ref)) CreateRequestSheet.show(context);
        },
      );
    }
    if (posts.isEmpty) {
      return HaretnaStateView(
        icon: Icons.inbox_outlined,
        title: 'لا توجد طلبات مطابقة حاليًا.',
        message: 'غيّر الفلاتر أو أضف طلب مساعدة جديدًا.',
        actionLabel: state.hasActiveFilters ? resetFiltersLabel : null,
        actionIcon: Icons.filter_alt_off_outlined,
        actionKey: const Key('empty_reset_filters'),
        onAction: state.hasActiveFilters
            ? () => ref.read(postsControllerProvider.notifier).resetFilters()
            : null,
      );
    }
    return ListView.builder(
      controller: _scrollController,
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 8, bottom: 24),
      itemCount: posts.length + 1 + (state.isLoadingMore ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == 0) {
          return _FeedHeader(
            title: state.isMine ? myRequestsLabel : 'طلبات الجيران',
            count: posts.length,
          );
        }
        final postIndex = index - 1;
        if (postIndex >= posts.length) {
          return const Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          );
        }
        final post = posts[postIndex];
        return PostCard(
          post: post,
          showAvailability: state.isMine,
          onTap: () => context.push('/posts/${post.id}'),
        );
      },
    );
  }
}

/// Slim banner that opens the neighborhood initiatives. It stays above the
/// feed, so it is reachable even when there are no requests.
class _InitiativesEntry extends StatelessWidget {
  const _InitiativesEntry();

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Material(
        color: c.primarySurface,
        borderRadius: BorderRadius.circular(14),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: const Key('home_initiatives'),
          onTap: () => context.push('/initiatives'),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                Icon(Icons.volunteer_activism_outlined,
                    size: 20, color: c.primary),
                const SizedBox(width: 10),
                Text(
                  'مبادرات الحي',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: c.primary,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'شارك جيرانك عملاً جماعياً',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5, color: c.textSecondary),
                  ),
                ),
                Icon(Icons.arrow_forward_ios_rounded,
                    size: 14, color: c.primary),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _NeighborhoodPill extends StatelessWidget {
  final String label;
  final VoidCallback onTap;

  const _NeighborhoodPill({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Semantics(
      button: true,
      label: 'تغيير الحي',
      child: Material(
        color: c.surfaceLow,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: const Key('home_neighborhood_pill'),
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 40),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.location_on_rounded, size: 14, color: c.primary),
                const SizedBox(width: 4),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: c.textPrimary,
                    ),
                  ),
                ),
                Icon(Icons.expand_more_rounded,
                    size: 18, color: c.textSecondary),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _FeedHeader extends StatelessWidget {
  final String title;
  final int count;

  const _FeedHeader({required this.title, required this.count});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 6, 20, 4),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: c.textPrimary,
              ),
            ),
          ),
          Text(
            '$count طلب',
            style: TextStyle(fontSize: 12.5, color: c.textMuted),
          ),
        ],
      ),
    );
  }
}

/// Static placeholder cards while the first page loads (no infinite
/// animation, so screens settle in tests).
class _FeedSkeleton extends StatelessWidget {
  const _FeedSkeleton();

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    Widget bar(double widthFactor, double height) => FractionallySizedBox(
          alignment: AlignmentDirectional.centerStart,
          widthFactor: widthFactor,
          child: Container(
            height: height,
            decoration: BoxDecoration(
              color: c.surfaceHigh,
              borderRadius: BorderRadius.circular(8),
            ),
          ),
        );
    return ListView.builder(
      key: const Key('home_loading'),
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 14, bottom: 24),
      itemCount: 3,
      itemBuilder: (context, _) => Container(
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: c.card,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: c.border.withValues(alpha: 0.5)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            bar(0.3, 20),
            const SizedBox(height: 12),
            bar(0.8, 16),
            const SizedBox(height: 8),
            bar(0.6, 12),
            const SizedBox(height: 16),
            bar(0.45, 12),
          ],
        ),
      ),
    );
  }
}
