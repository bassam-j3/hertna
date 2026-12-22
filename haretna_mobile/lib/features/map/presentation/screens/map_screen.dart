import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';

import '../../../../core/constants/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../posts/domain/entities/neighborhood.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import '../../../posts/presentation/controllers/posts_state.dart';
import '../../../posts/presentation/widgets/feed_filters_bar.dart';
import '../../../posts/presentation/widgets/post_card.dart';
import '../../domain/neighborhood_clusters.dart';
import '../map_tiles.dart';

/// Haretna gold, used for clusters that contain an urgent request.
const Color mapUrgentGold = Color(0xFFC99A2E);

const double _defaultZoom = 13;

/// Interactive neighborhood map.
///
/// Privacy by construction: the app never asks for device location (no GPS,
/// no location permission). Requests are drawn only on the canonical, coarse
/// neighborhood centroids published by `GET /neighborhoods`; a post never has
/// its own coordinate or address. The map shows exactly the feed's filtered
/// set ([PostsState.visiblePosts]).
class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});

  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  final MapController _mapController = MapController();
  String? _selectedNeighborhoodId;
  int _selectedIndex = 0;

  @override
  void dispose() {
    _mapController.dispose();
    super.dispose();
  }

  void _select(NeighborhoodCluster cluster) {
    setState(() {
      _selectedNeighborhoodId = cluster.neighborhood.id;
      _selectedIndex = 0;
    });
  }

  void _clearSelection() {
    if (_selectedNeighborhoodId == null) return;
    setState(() => _selectedNeighborhoodId = null);
  }

  void _recenter(LatLng center) {
    _mapController.move(center, _defaultZoom);
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(postsControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final neighborhoodsAsync = ref.watch(neighborhoodsProvider);
    final neighborhoods =
        neighborhoodsAsync.valueOrNull ?? const <Neighborhood>[];
    final tiles = ref.watch(mapTileLayersProvider);

    final visible = state.visiblePosts;
    final clusters = clusterPostsByNeighborhood(visible, neighborhoods);
    final placed = clusters.fold<int>(0, (sum, c) => sum + c.posts.length);
    final center = mapHomeCenter(
      neighborhoods: neighborhoods,
      clusters: clusters,
      ownNeighborhoodId: auth.user?.neighborhoodId,
    );

    NeighborhoodCluster? selected;
    for (final cluster in clusters) {
      if (cluster.neighborhood.id == _selectedNeighborhoodId) {
        selected = cluster;
      }
    }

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
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (auth.isOffline)
            const _Notice(
              key: Key('map_offline_notice'),
              icon: Icons.wifi_off_rounded,
              text:
                  'وضع غير متصل: تُعرض الطلبات المحمّلة مسبقاً فقط وقد لا تظهر الخريطة الأساسية.',
            ),
          const Padding(
            key: Key('map_helper_text'),
            padding: EdgeInsets.fromLTRB(16, 10, 16, 0),
            child: Text(
              'تظهر الطلبات على مراكز الأحياء التقريبية فقط. لا يطلب التطبيق GPS ولا يعرض موقعك أو أي عنوان دقيق.',
              style: TextStyle(
                fontSize: 12,
                height: 1.5,
                color: AppColors.textSecondary,
              ),
            ),
          ),
          const FeedFiltersBar(
            key: Key('map_filters'),
            searchFieldKey: Key('map_search'),
            neighborhoodFieldKey: Key('map_neighborhood'),
          ),
          const Divider(height: 1),
          Expanded(
            child: center == null
                ? _ListFallback(
                    state: state,
                    loadingNeighborhoods: neighborhoodsAsync.isLoading,
                  )
                : Stack(
                    children: [
                      Positioned.fill(
                        child: FlutterMap(
                          key: const Key('neighborhood_map'),
                          mapController: _mapController,
                          options: MapOptions(
                            initialCenter: center,
                            initialZoom: _defaultZoom,
                            minZoom: 5,
                            maxZoom: 18,
                            backgroundColor: AppColors.surfaceContainer,
                            interactionOptions: const InteractionOptions(
                              flags:
                                  InteractiveFlag.all & ~InteractiveFlag.rotate,
                            ),
                            onTap: (_, __) => _clearSelection(),
                          ),
                          children: [
                            ...tiles,
                            MarkerLayer(
                              markers: [
                                for (final cluster in clusters)
                                  Marker(
                                    point: cluster.point,
                                    width: 52,
                                    height: 52,
                                    child: _ClusterMarker(
                                      cluster: cluster,
                                      selected: cluster.neighborhood.id ==
                                          _selectedNeighborhoodId,
                                      onTap: () => _select(cluster),
                                    ),
                                  ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      PositionedDirectional(
                        top: 10,
                        start: 12,
                        child: _CountPill(
                          placed: placed,
                          unplaced: visible.length - placed,
                        ),
                      ),
                      PositionedDirectional(
                        top: 6,
                        end: 8,
                        child: IconButton.filled(
                          key: const Key('map_recenter'),
                          tooltip: 'إعادة التمركز على الحي',
                          style: IconButton.styleFrom(
                            backgroundColor: AppColors.surfaceLowest,
                            foregroundColor: AppColors.primary,
                          ),
                          onPressed: () => _recenter(center),
                          icon: const Icon(Icons.my_location_rounded),
                        ),
                      ),
                      if (state.isLoading && state.posts.isEmpty)
                        const Positioned(
                          top: 60,
                          left: 0,
                          right: 0,
                          child: Center(child: CircularProgressIndicator()),
                        ),
                      if (!state.isLoading && clusters.isEmpty)
                        Positioned(
                          left: 16,
                          right: 16,
                          bottom: 16,
                          child: _EmptyMapCard(state: state),
                        ),
                      if (selected != null)
                        Positioned(
                          left: 12,
                          right: 12,
                          bottom: 12,
                          child: _PreviewCard(
                            cluster: selected,
                            index: _selectedIndex.clamp(
                              0,
                              selected.posts.length - 1,
                            ),
                            onIndexChanged: (value) =>
                                setState(() => _selectedIndex = value),
                            onClose: _clearSelection,
                          ),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

class _ClusterMarker extends StatelessWidget {
  final NeighborhoodCluster cluster;
  final bool selected;
  final VoidCallback onTap;

  const _ClusterMarker({
    required this.cluster,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final color = cluster.hasUrgent ? mapUrgentGold : AppColors.primary;
    final count = cluster.posts.length;
    return Semantics(
      button: true,
      label: '${cluster.neighborhood.name}: $count طلب',
      child: GestureDetector(
        key: Key('map_marker_${cluster.neighborhood.id}'),
        onTap: onTap,
        child: Center(
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 150),
            width: selected ? 50 : 42,
            height: selected ? 50 : 42,
            decoration: BoxDecoration(
              color: color,
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 3),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.25),
                  blurRadius: 6,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            alignment: Alignment.center,
            child: Text(
              '$count',
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
                fontSize: 14,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _CountPill extends StatelessWidget {
  final int placed;
  final int unplaced;

  const _CountPill({required this.placed, required this.unplaced});

  @override
  Widget build(BuildContext context) {
    final text = unplaced > 0
        ? '$placed طلب على الخريطة • $unplaced بلا حي محدد'
        : '$placed طلب على الخريطة';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.surfaceLowest.withValues(alpha: 0.92),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.border),
      ),
      child: Text(
        text,
        key: const Key('map_count'),
        style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600),
      ),
    );
  }
}

class _PreviewCard extends StatelessWidget {
  final NeighborhoodCluster cluster;
  final int index;
  final ValueChanged<int> onIndexChanged;
  final VoidCallback onClose;

  const _PreviewCard({
    required this.cluster,
    required this.index,
    required this.onIndexChanged,
    required this.onClose,
  });

  @override
  Widget build(BuildContext context) {
    final post = cluster.posts[index];
    final total = cluster.posts.length;
    // Anonymous requests show only their structured summary — never a name.
    final title = post.isAnonymous
        ? (post.structuredSummary.isEmpty
            ? 'طلب مساعدة مجهول'
            : post.structuredSummary)
        : post.title;
    return Material(
      key: const Key('map_preview_card'),
      elevation: 6,
      color: AppColors.surfaceLowest,
      borderRadius: BorderRadius.circular(18),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 8, 14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.location_city_outlined,
                  size: 18,
                  color: AppColors.primary,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    cluster.neighborhood.displayName,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ),
                if (total > 1) ...[
                  IconButton(
                    key: const Key('map_preview_prev'),
                    tooltip: 'السابق',
                    visualDensity: VisualDensity.compact,
                    onPressed:
                        index > 0 ? () => onIndexChanged(index - 1) : null,
                    icon: const Icon(Icons.chevron_right_rounded),
                  ),
                  Text(
                    '${index + 1} / $total',
                    style: const TextStyle(fontSize: 12),
                  ),
                  IconButton(
                    key: const Key('map_preview_next'),
                    tooltip: 'التالي',
                    visualDensity: VisualDensity.compact,
                    onPressed: index < total - 1
                        ? () => onIndexChanged(index + 1)
                        : null,
                    icon: const Icon(Icons.chevron_left_rounded),
                  ),
                ],
                IconButton(
                  tooltip: 'إغلاق',
                  visualDensity: VisualDensity.compact,
                  onPressed: onClose,
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 8),
              child: Text(
                title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.bold,
                  height: 1.4,
                ),
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                _Tag(text: post.categoryLabel),
                _Tag(text: post.distanceBand.label),
                if (post.urgent) const _Tag(text: 'عاجل', urgent: true),
                if (post.isAnonymous) const _Tag(text: 'مجهول'),
              ],
            ),
            const SizedBox(height: 10),
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 8),
              child: SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  key: const Key('map_preview_open'),
                  onPressed: () => context.push('/posts/${post.id}'),
                  icon: const Icon(Icons.visibility_outlined),
                  label: const Text('عرض الطلب'),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Tag extends StatelessWidget {
  final String text;
  final bool urgent;

  const _Tag({required this.text, this.urgent = false});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: urgent ? AppColors.urgentHeroBg : AppColors.surfaceLow,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          color: urgent ? AppColors.urgentHeroTitle : AppColors.textSecondary,
        ),
      ),
    );
  }
}

class _EmptyMapCard extends ConsumerWidget {
  final PostsState state;

  const _EmptyMapCard({required this.state});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Material(
      key: const Key('map_empty_card'),
      elevation: 3,
      color: AppColors.surfaceLowest,
      borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              state.status == PostsStatus.error
                  ? (state.errorMessage ?? 'تعذر تحميل الطلبات.')
                  : 'لا توجد طلبات مطابقة على الخريطة.',
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 13, height: 1.5),
            ),
            const SizedBox(height: 8),
            if (state.hasActiveFilters)
              OutlinedButton.icon(
                onPressed: () =>
                    ref.read(postsControllerProvider.notifier).resetFilters(),
                icon: const Icon(Icons.filter_alt_off_outlined),
                label: const Text(resetFiltersLabel),
              )
            else
              OutlinedButton.icon(
                onPressed: () =>
                    ref.read(postsControllerProvider.notifier).refresh(),
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('إعادة المحاولة'),
              ),
          ],
        ),
      ),
    );
  }
}

/// Shown when no canonical neighborhood centroid is available (offline,
/// neighborhoods not loaded, or none published): an honest list instead of a
/// map with invented positions.
class _ListFallback extends ConsumerWidget {
  final PostsState state;
  final bool loadingNeighborhoods;

  const _ListFallback({
    required this.state,
    required this.loadingNeighborhoods,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (loadingNeighborhoods) {
      return const Center(child: CircularProgressIndicator());
    }
    final posts = state.visiblePosts;
    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(neighborhoodsProvider);
        await ref.read(postsControllerProvider.notifier).refresh();
      },
      child: ListView(
        key: const Key('map_list_fallback'),
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(top: 8, bottom: 24),
        children: [
          const _Notice(
            icon: Icons.map_outlined,
            text:
                'تعذر عرض الخريطة: لا تتوفر مواقع تقريبية للأحياء حالياً. تُعرض الطلبات كقائمة.',
          ),
          if (posts.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'لا توجد طلبات مطابقة حالياً.',
                textAlign: TextAlign.center,
              ),
            )
          else
            for (final post in posts)
              PostCard(
                post: post,
                onTap: () => context.push('/posts/${post.id}'),
              ),
        ],
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  final IconData icon;
  final String text;

  const _Notice({super.key, required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      padding: const EdgeInsets.all(10),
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
