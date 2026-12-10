import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../posts/domain/entities/neighborhood.dart';
import '../../../posts/domain/entities/post.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import '../../../posts/presentation/controllers/posts_state.dart';
import '../../../posts/presentation/widgets/post_card.dart';

/// Coarse, honest neighborhood browser.
///
/// There is no map tile, no GPS permission, no live location and no
/// fabricated pin. Geography is limited to a canonical neighborhood and the
/// four coarse bands returned by the server.
class MapScreen extends ConsumerWidget {
  const MapScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(postsControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final neighborhoods = ref.watch(neighborhoodsProvider).valueOrNull ?? const [];
    final userNeighborhoodId = auth.user?.neighborhoodId;

    return Scaffold(
      appBar: AppBar(
        title: const Text('استكشاف الأحياء'),
        actions: [
          IconButton(
            tooltip: 'الإشعارات',
            onPressed: () => context.push('/notifications'),
            icon: const Icon(Icons.notifications_none_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.primary,
        onRefresh: () => ref.read(postsControllerProvider.notifier).refresh(),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          children: [
            if (auth.isOffline)
              const _Notice(
                icon: Icons.wifi_off_rounded,
                text:
                    'وضع غير متصل: تُعرض الطلبات المحمّلة مسبقاً فقط، ولا يُستخدم أي موقع حي.',
              ),
            Card(
              margin: EdgeInsets.zero,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.location_city_outlined, color: AppColors.primary),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'الحي المرجعي',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'اختر حياً مفعّلاً لعرض الطلبات بالنسبة إليه. لا يطلب التطبيق GPS ولا يعرض موقعك أو موقع الطرف الآخر.',
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.5,
                        color: AppColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    KeyedSubtree(
                      key: ValueKey(
                        'map_neighborhood_${state.selectedNeighborhoodId ?? 'none'}',
                      ),
                      child: DropdownButtonFormField<String>(
                        key: const Key('map_neighborhood'),
                        initialValue: _dropdownValue(state, neighborhoods),
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'الحي',
                          prefixIcon: Icon(Icons.place_outlined),
                        ),
                        items: [
                          const DropdownMenuItem(
                            value: '',
                            child: Text('بدون حي مرجعي (غير محدد)'),
                          ),
                          for (final neighborhood in neighborhoods)
                            DropdownMenuItem(
                              value: neighborhood.id,
                              child: Text(
                                neighborhood.displayName,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ],
                        onChanged: (value) => ref
                            .read(postsControllerProvider.notifier)
                            .setNeighborhood(
                              value == null || value.isEmpty ? null : value,
                            ),
                      ),
                    ),
                    if (userNeighborhoodId != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 10),
                        child: TextButton.icon(
                          onPressed: () => ref
                              .read(postsControllerProvider.notifier)
                              .setNeighborhood(userNeighborhoodId),
                          icon: const Icon(Icons.home_outlined, size: 18),
                          label: const Text('استخدام حي حسابي'),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            const Text(
              'نطاق المسافة',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                _BandChip(
                  label: 'كل النطاقات',
                  selected: state.selectedBand == null,
                  onTap: () => ref
                      .read(postsControllerProvider.notifier)
                      .setBand(null),
                ),
                for (final band in DistanceBand.values)
                  _BandChip(
                    label: band.label,
                    selected: state.selectedBand == band,
                    onTap: () => ref
                        .read(postsControllerProvider.notifier)
                        .setBand(band),
                  ),
              ],
            ),
            const SizedBox(height: 14),
            _ResultsHeader(state: state),
            const SizedBox(height: 4),
            if (state.isLoading && state.posts.isEmpty)
              const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (state.status == PostsStatus.error && state.posts.isEmpty)
              _ErrorView(
                message: state.errorMessage ?? 'تعذر تحميل الطلبات.',
                onRetry: () =>
                    ref.read(postsControllerProvider.notifier).refresh(),
              )
            else if (state.visiblePosts.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 36, horizontal: 12),
                child: Column(
                  children: [
                    Icon(
                      Icons.travel_explore_outlined,
                      size: 48,
                      color: AppColors.textMuted,
                    ),
                    SizedBox(height: 10),
                    Text(
                      'لا توجد طلبات ضمن هذا النطاق والحي.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13, height: 1.6),
                    ),
                    SizedBox(height: 4),
                    Text(
                      'جرّب نطاقاً أوسع أو حياً آخر. المسافة تقديرية ضمن أربع فئات فقط.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.5,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              )
            else
              for (final post in state.visiblePosts)
                PostCard(
                  post: post,
                  onTap: () => context.push('/posts/${post.id}'),
                ),
          ],
        ),
      ),
    );
  }

  String? _dropdownValue(
    PostsState state,
    List<Neighborhood> neighborhoods,
  ) {
    final selected = state.selectedNeighborhoodId;
    if (selected == null) return '';
    if (neighborhoods.any((row) => row.id == selected)) return selected;
    return '';
  }
}

class _ResultsHeader extends StatelessWidget {
  final PostsState state;

  const _ResultsHeader({required this.state});

  @override
  Widget build(BuildContext context) {
    final count = state.visiblePosts.length;
    return Row(
      children: [
        Expanded(
          child: Text(
            '$count طلب${count == 1 ? '' : 'ات'} في هذا العرض',
            style: const TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: AppColors.textSecondary,
            ),
          ),
        ),
        TextButton(
          onPressed: () => context.push('/home'),
          child: const Text('كل الطلبات'),
        ),
      ],
    );
  }
}

class _BandChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _BandChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return FilterChip(
      label: Text(label),
      selected: selected,
      showCheckmark: false,
      onSelected: (_) => onTap(),
      labelStyle: TextStyle(
        fontSize: 11.5,
        color: selected ? AppColors.onPrimaryContainer : AppColors.textSecondary,
      ),
      selectedColor: AppColors.primaryContainer,
      backgroundColor: AppColors.surfaceLowest,
      side: BorderSide(color: selected ? AppColors.primary : AppColors.border),
    );
  }
}

class _Notice extends StatelessWidget {
  final IconData icon;
  final String text;

  const _Notice({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.urgentHeroBg,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: AppColors.secondary),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(
                fontSize: 12,
                height: 1.5,
                color: AppColors.secondary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ErrorView extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const _ErrorView({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(28),
      child: Column(
        children: [
          const Icon(Icons.wifi_off_rounded, size: 44, color: AppColors.textMuted),
          const SizedBox(height: 10),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, height: 1.6),
          ),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: onRetry, child: const Text('إعادة المحاولة')),
        ],
      ),
    );
  }
}
