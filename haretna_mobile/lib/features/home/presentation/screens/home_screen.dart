import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/haretna_logo.dart';
import '../../../../shared/widgets/haretna_notice.dart';
import '../../../../shared/widgets/haretna_pill.dart';
import '../../../../shared/widgets/haretna_state_view.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../notifications/presentation/controllers/notifications_controller.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import '../../../posts/presentation/controllers/posts_state.dart';
import '../../../posts/presentation/widgets/create_request_sheet.dart';
import '../../../posts/presentation/widgets/feed_filters_bar.dart';
import '../../../posts/presentation/widgets/post_card.dart';

/// Stitch v2 Home feed: emblem + "حارتنا" header with the viewer's
/// neighborhood pill and a notifications bell (unread badge), the shared
/// search/filter bar, and the request feed with pull-to-refresh.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  final _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(_onScroll);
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
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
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
                label: user?.neighborhood ?? 'حي غير محدد',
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
                onRefresh: () =>
                    ref.read(postsControllerProvider.notifier).refresh(),
                child: _buildFeed(state),
              ),
            ),
          ],
        ),
      ),
    );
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
        onAction: () => CreateRequestSheet.show(context),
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

class _NeighborhoodPill extends StatelessWidget {
  final String label;

  const _NeighborhoodPill({required this.label});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Container(
      key: const Key('home_neighborhood_pill'),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: c.surfaceLow,
        borderRadius: BorderRadius.circular(999),
      ),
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
        ],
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
