import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../posts/domain/entities/post.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import '../../../posts/presentation/controllers/posts_state.dart';
import '../../../posts/presentation/widgets/category_selector.dart';
import '../../../posts/presentation/widgets/post_card.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  final _scrollController = ScrollController();
  final _searchController = TextEditingController();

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
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);
    final state = ref.watch(postsControllerProvider);
    final neighborhoodsAsync = ref.watch(neighborhoodsProvider);
    final user = auth.user;
    final neighborhoods = neighborhoodsAsync.valueOrNull ?? const [];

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
            onPressed: () => context.go('/notifications'),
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
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              child: TextField(
                key: const Key('home_search'),
                controller: _searchController,
                textInputAction: TextInputAction.search,
                onSubmitted: (value) =>
                    ref.read(postsControllerProvider.notifier).search(value),
                decoration: InputDecoration(
                  hintText: 'ابحث في طلبات الجيران',
                  prefixIcon: const Icon(Icons.search_rounded),
                  suffixIcon: _searchController.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'مسح البحث',
                          onPressed: () {
                            _searchController.clear();
                            ref.read(postsControllerProvider.notifier).search('');
                          },
                          icon: const Icon(Icons.close_rounded),
                        ),
                ),
                onChanged: (_) => setState(() {}),
              ),
            ),
            const SizedBox(height: 8),
            SizedBox(
              height: 44,
              child: Row(
                children: [
                  const SizedBox(width: 16),
                  const Icon(Icons.location_on_outlined,
                      size: 18, color: AppColors.textMuted),
                  const SizedBox(width: 6),
                  Expanded(
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<String>(
                        value: neighborhoods.any(
                          (row) => row.id == state.selectedNeighborhoodId,
                        )
                            ? state.selectedNeighborhoodId!
                            : '',
                        isExpanded: true,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.textPrimary,
                        ),
                        items: [
                          const DropdownMenuItem(value: '', child: Text('كل الأحياء المفعّلة')),
                          ...neighborhoods.map(
                            (row) => DropdownMenuItem(
                              value: row.id,
                              child: Text(row.displayName, overflow: TextOverflow.ellipsis),
                            ),
                          ),
                        ],
                        onChanged: (value) => ref
                            .read(postsControllerProvider.notifier)
                            .setNeighborhood(value == null || value.isEmpty ? null : value),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                ],
              ),
            ),
            CategorySelector(
              selectedCategory: state.selectedCategory,
              onSelected: (category) =>
                  ref.read(postsControllerProvider.notifier).setCategory(category),
            ),
            const SizedBox(height: 4),
            SizedBox(
              height: 34,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: [
                  _bandChip(state, null, 'كل المسافات'),
                  for (final band in DistanceBand.values)
                    _bandChip(state, band, band.label),
                ],
              ),
            ),
            const SizedBox(height: 4),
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

  Widget _bandChip(PostsState state, DistanceBand? band, String label) {
    final selected = state.selectedBand == band;
    return Padding(
      padding: const EdgeInsetsDirectional.only(end: 8),
      child: FilterChip(
        label: Text(label),
        selected: selected,
        showCheckmark: false,
        onSelected: (_) =>
            ref.read(postsControllerProvider.notifier).setBand(band),
        labelStyle: TextStyle(
          fontSize: 11,
          color: selected ? AppColors.onPrimaryContainer : AppColors.textSecondary,
        ),
        selectedColor: AppColors.primaryContainer,
        backgroundColor: AppColors.surfaceLowest,
        side: BorderSide(color: selected ? AppColors.primary : AppColors.border),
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
        children: const [
          SizedBox(height: 80),
          Icon(Icons.inbox_outlined, size: 54, color: AppColors.textMuted),
          SizedBox(height: 12),
          Text(
            'لا توجد طلبات مطابقة حاليًا.',
            textAlign: TextAlign.center,
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          SizedBox(height: 6),
          Text(
            'غيّر الفلاتر أو أضف طلب مساعدة جديدًا.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
          ),
        ],
      );
    }
    return ListView.builder(
      controller: _scrollController,
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 4, bottom: 24),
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
          onTap: () => context.go('/posts/${post.id}'),
        );
      },
    );
  }
}
