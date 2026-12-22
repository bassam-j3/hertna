import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import '../../../posts/presentation/controllers/posts_state.dart';
import '../../../posts/presentation/widgets/feed_filters_bar.dart';
import '../../../posts/presentation/widgets/post_card.dart';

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
    final user = auth.user;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(
          children: [
            const Icon(Icons.handshake_rounded, color: AppColors.primary),
            const SizedBox(width: 8),
            const Text('حارتنا'),
            const SizedBox(width: 10),
            Flexible(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: AppColors.surfaceLow,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  user?.neighborhood ?? 'حي غير محدد',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'الإشعارات',
            onPressed: () => context.push('/notifications'),
            icon: const Icon(Icons.notifications_none_rounded),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            if (auth.isOffline)
              Container(
                width: double.infinity,
                color: AppColors.urgentHeroBg,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: const Text(
                  'وضع غير متصل: العرض من الذاكرة، والإجراءات المحمية معطّلة.',
                  style: TextStyle(fontSize: 12, color: AppColors.secondary),
                ),
              ),
            const FeedFiltersBar(
              key: Key('home_filters'),
              searchFieldKey: Key('home_search'),
              neighborhoodFieldKey: Key('home_neighborhood'),
            ),
            const Divider(height: 1),
            Expanded(
              child: RefreshIndicator(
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
      return const Center(child: CircularProgressIndicator());
    }
    if (state.status == PostsStatus.error && state.posts.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          const SizedBox(height: 80),
          const Icon(Icons.wifi_off_rounded, size: 48, color: AppColors.textMuted),
          const SizedBox(height: 12),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 32),
            child: Text(
              state.errorMessage ?? 'تعذر تحميل الطلبات.',
              textAlign: TextAlign.center,
              style: const TextStyle(height: 1.6),
            ),
          ),
          const SizedBox(height: 12),
          Center(
            child: OutlinedButton.icon(
              onPressed: () =>
                  ref.read(postsControllerProvider.notifier).loadFirstPage(),
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('إعادة المحاولة'),
            ),
          ),
        ],
      );
    }
    if (posts.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          const SizedBox(height: 80),
          const Icon(Icons.inbox_outlined, size: 54, color: AppColors.textMuted),
          const SizedBox(height: 12),
          const Text(
            'لا توجد طلبات مطابقة حاليًا.',
            textAlign: TextAlign.center,
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          const Text(
            'غيّر الفلاتر أو أضف طلب مساعدة جديدًا.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
          ),
          if (state.hasActiveFilters) ...[
            const SizedBox(height: 12),
            Center(
              child: OutlinedButton.icon(
                key: const Key('empty_reset_filters'),
                onPressed: () =>
                    ref.read(postsControllerProvider.notifier).resetFilters(),
                icon: const Icon(Icons.filter_alt_off_outlined),
                label: const Text(resetFiltersLabel),
              ),
            ),
          ],
        ],
      );
    }
    return ListView.builder(
      controller: _scrollController,
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 8, bottom: 24),
      itemCount: posts.length + (state.isLoadingMore ? 1 : 0),
      itemBuilder: (context, index) {
        if (index >= posts.length) {
          return const Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          );
        }
        final post = posts[index];
        return PostCard(
          post: post,
          onTap: () => context.push('/posts/${post.id}'),
        );
      },
    );
  }
}
