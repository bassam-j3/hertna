class Neighborhood {
  final String id;
  final String city;
  final String name;
  final String slug;
  final double? centroidLat;
  final double? centroidLng;

  const Neighborhood({
    required this.id,
    required this.city,
    required this.name,
    required this.slug,
    this.centroidLat,
    this.centroidLng,
  });

  bool get hasCanonicalCentroid => centroidLat != null && centroidLng != null;

  String get displayName => city.trim().isEmpty ? name : '$city — $name';
}
