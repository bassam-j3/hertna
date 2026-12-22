import 'category_filter.dart';

enum NeedCategory {
  food('FOOD', 'طعام'),
  clothing('CLOTHING', 'ملابس'),
  household('HOUSEHOLD', 'مستلزمات منزلية'),
  furniture('FURNITURE', 'أثاث'),
  tools('TOOLS', 'أدوات'),
  transport('TRANSPORT', 'نقل'),
  medical('MEDICAL', 'طبي'),
  other('OTHER', 'أخرى');

  final String code;
  final String label;

  const NeedCategory(this.code, this.label);

  static NeedCategory? fromCode(String? value) {
    for (final category in NeedCategory.values) {
      if (category.code == value) return category;
    }
    return null;
  }
}

enum NeedKind {
  item('ITEM', 'عنصر / مادة'),
  service('SERVICE', 'خدمة'),
  delivery('DELIVERY', 'توصيل'),
  repair('REPAIR', 'إصلاح');

  final String code;
  final String label;

  const NeedKind(this.code, this.label);

  static NeedKind? fromCode(String? value) {
    for (final need in NeedKind.values) {
      if (need.code == value) return need;
    }
    return null;
  }
}

enum DistanceBand {
  sameNeighborhood('SAME_NEIGHBORHOOD', 'نفس الحي'),
  nearby('NEARBY', 'قريب'),
  far('FAR', 'بعيد'),
  unknown('UNKNOWN', 'غير محدد');

  final String code;
  final String label;

  const DistanceBand(this.code, this.label);

  static DistanceBand fromWire(String? value) {
    for (final band in DistanceBand.values) {
      if (band.code == value) return band;
    }
    return DistanceBand.unknown;
  }
}

class PublicNeighborhood {
  final String id;
  final String city;
  final String name;
  final String slug;

  const PublicNeighborhood({
    required this.id,
    required this.city,
    required this.name,
    required this.slug,
  });
}

class PostAuthor {
  final String id;
  final String name;
  final String? avatar;
  final String? neighborhood;

  const PostAuthor({
    required this.id,
    required this.name,
    this.avatar,
    this.neighborhood,
  });
}

class Post {
  final String id;
  final String title;
  final String description;
  final String category;
  final bool urgent;
  final String location;
  final String? image;
  final bool isAnonymous;
  final List<String> tags;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final NeedCategory? anonymousCategory;
  final NeedKind? anonymousNeed;
  final int? anonymousQuantity;
  final PostAuthor? user;
  final PublicNeighborhood? neighborhood;
  final DistanceBand distanceBand;

  /// Server-computed: true only when the signed-in viewer authored this
  /// request. The only owner signal for anonymous requests, which never
  /// carry a requester identity. False when the server omits it.
  final bool viewerIsOwner;

  const Post({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.urgent,
    required this.location,
    this.image,
    required this.isAnonymous,
    this.tags = const [],
    this.createdAt,
    this.updatedAt,
    this.anonymousCategory,
    this.anonymousNeed,
    this.anonymousQuantity,
    this.user,
    this.neighborhood,
    this.distanceBand = DistanceBand.unknown,
    this.viewerIsOwner = false,
  });

  String get categoryLabel {
    if (isAnonymous) return anonymousCategory?.label ?? 'غير مصنف';
    final controlled = CategoryFilter.fromRaw(category);
    return controlled?.label ??
        (category.trim().isEmpty ? 'غير مصنف' : category);
  }

  String get structuredSummary {
    final parts = <String>[
      if (anonymousCategory != null) anonymousCategory!.label,
      if (anonymousNeed != null) anonymousNeed!.label,
      if (anonymousQuantity != null) 'الكمية: ${anonymousQuantity!}',
    ];
    return parts.join(' • ');
  }
}
