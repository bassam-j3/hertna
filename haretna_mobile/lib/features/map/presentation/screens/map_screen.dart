import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../posts/domain/entities/neighborhood.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import '../../../posts/presentation/controllers/posts_state.dart';
import '../../../posts/presentation/widgets/feed_filters_bar.dart';
import '../../../posts/presentation/widgets/post_card.dart';
import '../../domain/neighborhood_clusters.dart';
import '../map_tiles.dart';

const double _defaultZoom = 13;

/// Map heights below this start with the floating filter panel collapsed.
const double _expandedPanelMinHeight = 720;

const String _mapHelperText =
    'تظهر الطلبات على مراكز الأحياء التقريبية فقط. لا يطلب التطبيق GPS ولا يعرض موقعك أو أي عنوان دقيق.';

/// Interactive neighborhood map (Stitch v2 "Neighborhood Map View").
///
/// Privacy by construction: the app never asks for device location (no GPS,
/// no location permission). Requests are drawn only on the canonical, coarse
/// neighborhood centroids published by `GET /neighborhoods`; a post never has
/// its own coordinate or address. The map shows exactly the feed's filtered
/// set ([PostsState.visiblePosts]).
///
/// Layout: the map fills the body; the search/filter panel floats over its
/// top edge (collapsible), and the request count, recenter button and the
/// selected-neighborhood preview card float over its bottom edge.
class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});

  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  final MapController _mapController = MapController();
  String? _selectedNeighborhoodId;
  int _selectedIndex = 0;

  /// Null until the first layout: the panel starts expanded only when the
  /// map area is tall enough to still show the markers beneath it.
  bool? _filtersExpanded;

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

  /// Where the map looks from: the chosen neighborhood, otherwise the one
  /// distances are measured from.
  String? _focusOf(PostsState state) =>
      state.selectedNeighborhoodId ?? state.originNeighborhoodId;

  void _follow(String? neighborhoodId) {
    final rows = ref.read(neighborhoodsProvider).valueOrNull;
    for (final row in rows ?? const <Neighborhood>[]) {
      if (row.id == neighborhoodId && row.hasCanonicalCentroid) {
        _recenter(LatLng(row.centroidLat!, row.centroidLng!));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(
      postsControllerProvider.select(_focusOf),
      (_, focus) => _follow(focus),
    );
    final c = context.haretna;
    final state = ref.watch(postsControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final neighborhoodsAsync = ref.watch(neighborhoodsProvider);
    final neighborhoods =
        neighborhoodsAsync.valueOrNull ?? const <Neighborhood>[];
    final tiles = ref.watch(mapTileLayersProvider);

    final visible = state.visiblePosts;
    final clusters = clusterPostsByNeighborhood(visible, neighborhoods);
    final placed =
        clusters.fold<int>(0, (sum, cluster) => sum + cluster.posts.length);
    final center = mapHomeCenter(
      neighborhoods: neighborhoods,
      clusters: clusters,
      ownNeighborhoodId: _focusOf(state) ?? auth.user?.neighborhoodId,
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
          Expanded(
            child: center == null
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const _HelperText(
                        padding: EdgeInsets.fromLTRB(16, 10, 16, 0),
                      ),
                      const FeedFiltersBar(
                        key: Key('map_filters'),
                        searchFieldKey: Key('map_search'),
                        neighborhoodFieldKey: Key('map_neighborhood'),
                      ),
                      const SizedBox(height: 8),
                      Divider(height: 1, color: c.border),
                      Expanded(
                        child: _ListFallback(
                          state: state,
                          loadingNeighborhoods: neighborhoodsAsync.isLoading,
                        ),
                      ),
                    ],
                  )
                : LayoutBuilder(
                    builder: (context, constraints) {
                      final filtersExpanded = _filtersExpanded ??=
                          constraints.maxHeight >= _expandedPanelMinHeight;
                      return Stack(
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
                                backgroundColor: c.surfaceContainer,
                                interactionOptions: const InteractionOptions(
                                  flags: InteractiveFlag.all &
                                      ~InteractiveFlag.rotate,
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
                                        width: 60,
                                        height: 64,
                                        // The pin's tip sits on the centroid.
                                        alignment: Alignment.topCenter,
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
                          Positioned(
                            top: 10,
                            left: 12,
                            right: 12,
                            child: _FilterPanel(
                              maxHeight: constraints.maxHeight * 0.55,
                              expanded: filtersExpanded,
                              activeFilters: state.hasActiveFilters,
                              onToggle: () => setState(
                                () => _filtersExpanded = !filtersExpanded,
                              ),
                            ),
                          ),
                          if (state.isLoading && state.posts.isEmpty)
                            const Center(child: CircularProgressIndicator()),
                          Positioned(
                            left: 12,
                            right: 12,
                            bottom: 12,
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Expanded(
                                      child: Align(
                                        alignment:
                                            AlignmentDirectional.centerStart,
                                        child: _CountPill(
                                          placed: placed,
                                          unplaced: visible.length - placed,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    _RecenterButton(
                                      onPressed: () => _recenter(center),
                                    ),
                                  ],
                                ),
                                if (selected != null) ...[
                                  const SizedBox(height: 10),
                                  _PreviewCard(
                                    cluster: selected,
                                    index: _selectedIndex.clamp(
                                      0,
                                      selected.posts.length - 1,
                                    ),
                                    onIndexChanged: (value) =>
                                        setState(() => _selectedIndex = value),
                                    onClose: _clearSelection,
                                  ),
                                ] else if (!state.isLoading &&
                                    clusters.isEmpty) ...[
                                  const SizedBox(height: 10),
                                  _EmptyMapCard(state: state),
                                ],
                              ],
                            ),
                          ),
                        ],
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

class _HelperText extends StatelessWidget {
  final EdgeInsetsGeometry padding;

  const _HelperText({required this.padding});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Padding(
      key: const Key('map_helper_text'),
      padding: padding,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Icon(Icons.shield_outlined, size: 15, color: c.primary),
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              _mapHelperText,
              style: TextStyle(
                fontSize: 11.5,
                height: 1.5,
                color: c.textSecondary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Frosted, rounded search/filter panel floating over the map.
class _FilterPanel extends StatelessWidget {
  final double maxHeight;
  final bool expanded;
  final bool activeFilters;
  final VoidCallback onToggle;

  const _FilterPanel({
    required this.maxHeight,
    required this.expanded,
    required this.activeFilters,
    required this.onToggle,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Material(
      key: const Key('map_filter_panel'),
      color: c.surface.withValues(alpha: 0.96),
      elevation: 3,
      shadowColor: Colors.black.withValues(alpha: 0.18),
      borderRadius: BorderRadius.circular(24),
      clipBehavior: Clip.antiAlias,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: SingleChildScrollView(
          padding: const EdgeInsets.only(bottom: 10),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              InkWell(
                key: const Key('map_filters_toggle'),
                onTap: onToggle,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 8, 0),
                  child: Row(
                    children: [
                      Icon(Icons.travel_explore_rounded,
                          size: 20, color: c.primary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'البحث والفلاتر',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: c.textPrimary,
                          ),
                        ),
                      ),
                      if (activeFilters && !expanded)
                        Container(
                          width: 8,
                          height: 8,
                          margin: const EdgeInsetsDirectional.only(end: 6),
                          decoration: BoxDecoration(
                            color: c.accent,
                            shape: BoxShape.circle,
                          ),
                        ),
                      Icon(
                        expanded
                            ? Icons.expand_less_rounded
                            : Icons.expand_more_rounded,
                        color: c.textSecondary,
                        semanticLabel:
                            expanded ? 'إخفاء الفلاتر' : 'إظهار الفلاتر',
                      ),
                      const SizedBox(width: 8),
                    ],
                  ),
                ),
              ),
              const _HelperText(padding: EdgeInsets.fromLTRB(16, 6, 16, 0)),
              if (expanded)
                const FeedFiltersBar(
                  key: Key('map_filters'),
                  searchFieldKey: Key('map_search'),
                  neighborhoodFieldKey: Key('map_neighborhood'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RecenterButton extends StatelessWidget {
  final VoidCallback onPressed;

  const _RecenterButton({required this.onPressed});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return FloatingActionButton.small(
      key: const Key('map_recenter'),
      heroTag: null,
      tooltip: 'إعادة التمركز على الحي',
      backgroundColor: c.card,
      foregroundColor: c.primary,
      elevation: 4,
      shape: const CircleBorder(),
      onPressed: onPressed,
      child: const Icon(Icons.center_focus_strong_rounded),
    );
  }
}

/// Map pin: a round count badge with a tail whose tip marks the centroid.
/// Gold when the neighborhood has an urgent request.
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
    final c = context.haretna;
    final color = cluster.hasUrgent ? c.brandGold : c.primaryFill;
    final count = cluster.posts.length;
    final size = selected ? 50.0 : 42.0;
    return Semantics(
      button: true,
      label: '${cluster.neighborhood.name}: $count طلب',
      child: GestureDetector(
        key: Key('map_marker_${cluster.neighborhood.id}'),
        onTap: onTap,
        child: Align(
          alignment: Alignment.bottomCenter,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 150),
                width: size,
                height: size,
                decoration: BoxDecoration(
                  color: color,
                  shape: BoxShape.circle,
                  border: Border.all(color: c.card, width: 3),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.28),
                      blurRadius: 8,
                      offset: const Offset(0, 3),
                    ),
                  ],
                ),
                alignment: Alignment.center,
                child: Text(
                  '$count',
                  textScaler: TextScaler.noScaling,
                  style: TextStyle(
                    color: c.onPrimaryFill,
                    fontWeight: FontWeight.bold,
                    fontSize: selected ? 16 : 14,
                  ),
                ),
              ),
              CustomPaint(
                size: const Size(14, 9),
                painter: _PinTailPainter(color: color),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PinTailPainter extends CustomPainter {
  final Color color;

  const _PinTailPainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final path = ui.Path()
      ..moveTo(0, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width / 2, size.height)
      ..close();
    canvas.drawPath(path, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_PinTailPainter oldDelegate) => oldDelegate.color != color;
}

class _CountPill extends StatelessWidget {
  final int placed;
  final int unplaced;

  const _CountPill({required this.placed, required this.unplaced});

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    final text = unplaced > 0
        ? '$placed طلب على الخريطة • $unplaced بلا حي محدد'
        : '$placed طلب على الخريطة';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: c.surface.withValues(alpha: 0.95),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: c.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.12),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(
              color: c.primaryFill,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              text,
              key: const Key('map_count'),
              style: TextStyle(
                fontSize: 11.5,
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
    final c = context.haretna;
    final post = cluster.posts[index];
    final total = cluster.posts.length;
    final title = post.displayTitle;
    final tone = post.urgent ? c.brandGold : c.primary;
    return Material(
      key: const Key('map_preview_card'),
      elevation: 8,
      shadowColor: Colors.black.withValues(alpha: 0.3),
      color: c.card,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color:
                context.isDarkMode ? c.border : c.border.withValues(alpha: 0.5),
          ),
        ),
        padding: const EdgeInsets.fromLTRB(14, 8, 6, 14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.location_city_outlined, size: 17, color: c.primary),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    cluster.neighborhood.displayName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: c.textSecondary,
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
                    style: TextStyle(fontSize: 12, color: c.textSecondary),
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
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 52,
                    height: 52,
                    decoration: BoxDecoration(
                      color: tone.withValues(
                        alpha: context.isDarkMode ? 0.2 : 0.12,
                      ),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    alignment: Alignment.center,
                    child: Icon(
                      post.urgent
                          ? Icons.priority_high_rounded
                          : Icons.volunteer_activism_outlined,
                      color: tone,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.bold,
                            height: 1.4,
                            color: c.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: [
                            if (post.assistanceType != null)
                              _Tag(text: post.assistanceType!.label),
                            _Tag(text: post.categoryLabel),
                            _Tag(text: post.distanceBand.label),
                            if (post.urgent)
                              const _Tag(text: 'عاجل', urgent: true),
                            if (post.isAnonymous) const _Tag(text: 'مجهول'),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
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
    final c = context.haretna;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: urgent ? c.urgentHeroBg : c.surfaceLow,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          color: urgent ? c.urgentHeroTitle : c.textSecondary,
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
    final c = context.haretna;
    return Material(
      key: const Key('map_empty_card'),
      elevation: 6,
      shadowColor: Colors.black.withValues(alpha: 0.3),
      color: c.card,
      borderRadius: BorderRadius.circular(20),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.search_off_rounded, color: c.textMuted),
            const SizedBox(height: 6),
            Text(
              state.status == PostsStatus.error
                  ? (state.errorMessage ?? 'تعذر تحميل الطلبات.')
                  : 'لا توجد طلبات مطابقة على الخريطة.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13, height: 1.5, color: c.textPrimary),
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
            Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                'لا توجد طلبات مطابقة حالياً.',
                textAlign: TextAlign.center,
                style: TextStyle(color: context.haretna.textSecondary),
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
    final c = context.haretna;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: c.urgentHeroBg,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: c.urgentHeroTitle),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                fontSize: 12,
                height: 1.5,
                color: c.urgentHeroTitle,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
