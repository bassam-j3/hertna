import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../../../core/theme/haretna_colors.dart';

import '../../../posts/presentation/controllers/posts_controller.dart';
import '../map_tiles.dart';

/// Small, non-interactive map of a request's neighborhood centroid (coarse,
/// canonical estimate from `GET /neighborhoods`). Renders nothing when the
/// neighborhood or its centroid is unknown; never uses device location.
class NeighborhoodPreviewMap extends ConsumerWidget {
  final String? neighborhoodId;
  final double height;

  const NeighborhoodPreviewMap({
    super.key,
    required this.neighborhoodId,
    this.height = 140,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final id = neighborhoodId;
    if (id == null) return const SizedBox.shrink();
    final neighborhoods = ref.watch(neighborhoodsProvider).valueOrNull;
    if (neighborhoods == null) return const SizedBox.shrink();
    LatLng? point;
    for (final row in neighborhoods) {
      if (row.id == id && row.hasCanonicalCentroid) {
        point = LatLng(row.centroidLat!, row.centroidLng!);
      }
    }
    if (point == null) return const SizedBox.shrink();
    final tiles = ref.watch(mapTileLayersProvider);

    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: SizedBox(
          key: const Key('neighborhood_preview_map'),
          height: height,
          child: IgnorePointer(
            child: FlutterMap(
              options: MapOptions(
                initialCenter: point,
                initialZoom: 14,
                backgroundColor: context.haretna.surfaceContainer,
                interactionOptions: const InteractionOptions(
                  flags: InteractiveFlag.none,
                ),
              ),
              children: [
                ...tiles,
                // A soft area marker, not a pin: the centroid is an estimate
                // for the whole neighborhood.
                CircleLayer(
                  circles: [
                    CircleMarker(
                      point: point,
                      radius: 400,
                      useRadiusInMeter: true,
                      color: context.haretna.primary.withValues(alpha: 0.18),
                      borderColor: context.haretna.primary,
                      borderStrokeWidth: 2,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
