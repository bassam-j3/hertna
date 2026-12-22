import 'package:latlong2/latlong.dart';

import '../../posts/domain/entities/neighborhood.dart';
import '../../posts/domain/entities/post.dart';

/// Requests grouped on one canonical neighborhood centroid.
///
/// Coordinates come only from `GET /neighborhoods` (canonical, coarse
/// centroid estimates). Posts never carry coordinates, are never placed on a
/// personal location, and posts whose neighborhood has no centroid are simply
/// not drawn.
class NeighborhoodCluster {
  final Neighborhood neighborhood;
  final List<Post> posts;

  const NeighborhoodCluster({required this.neighborhood, required this.posts});

  LatLng get point =>
      LatLng(neighborhood.centroidLat!, neighborhood.centroidLng!);

  bool get hasUrgent => posts.any((post) => post.urgent);
}

/// Groups [posts] by their public neighborhood, keeping the posts' order.
List<NeighborhoodCluster> clusterPostsByNeighborhood(
  List<Post> posts,
  List<Neighborhood> neighborhoods,
) {
  final byId = {
    for (final row in neighborhoods)
      if (row.hasCanonicalCentroid) row.id: row,
  };
  final grouped = <String, List<Post>>{};
  for (final post in posts) {
    final id = post.neighborhood?.id;
    if (id == null || !byId.containsKey(id)) continue;
    grouped.putIfAbsent(id, () => []).add(post);
  }
  return [
    for (final entry in grouped.entries)
      NeighborhoodCluster(neighborhood: byId[entry.key]!, posts: entry.value),
  ];
}

/// Where the map (and the recenter button) should look: the viewer's own
/// neighborhood centroid when known, otherwise the middle of the drawn
/// clusters, otherwise the middle of all enabled neighborhoods. Null when no
/// canonical centroid exists at all.
LatLng? mapHomeCenter({
  required List<Neighborhood> neighborhoods,
  required List<NeighborhoodCluster> clusters,
  String? ownNeighborhoodId,
}) {
  for (final row in neighborhoods) {
    if (row.id == ownNeighborhoodId && row.hasCanonicalCentroid) {
      return LatLng(row.centroidLat!, row.centroidLng!);
    }
  }
  final points = clusters.isNotEmpty
      ? clusters.map((cluster) => cluster.point).toList()
      : [
          for (final row in neighborhoods)
            if (row.hasCanonicalCentroid)
              LatLng(row.centroidLat!, row.centroidLng!),
        ];
  if (points.isEmpty) return null;
  final lat = points.map((p) => p.latitude).reduce((a, b) => a + b);
  final lng = points.map((p) => p.longitude).reduce((a, b) => a + b);
  return LatLng(lat / points.length, lng / points.length);
}
