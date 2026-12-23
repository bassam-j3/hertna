import '../../../swaps/domain/entities/swap.dart' show AssistanceKind;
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

/// Lifecycle of a request as the server reports it (`availability`).
///
/// The public feed only lists [open] requests; the owner's own list
/// (`scope=mine`) carries every non-archived state. A value this build does
/// not know yet maps to [unknown] instead of failing the whole page.
enum PostAvailability {
  open('OPEN', 'مفتوح'),
  matched('MATCHED', 'تمت المطابقة'),
  closed('CLOSED_UNFULFILLED', 'مغلق'),
  fulfilled('FULFILLED', 'مكتمل'),
  unknown('UNKNOWN', 'حالة غير معروفة');

  final String code;
  final String label;

  const PostAvailability(this.code, this.label);

  /// Null when the server omitted the field (older API); [unknown] for a
  /// value this build does not recognise.
  static PostAvailability? fromWire(Object? value) {
    if (value is! String || value.trim().isEmpty) return null;
    final code = value.trim().toUpperCase();
    // The server enum is CLOSED_UNFULFILLED; also accept the short form.
    if (code == 'CLOSED') return PostAvailability.closed;
    for (final availability in PostAvailability.values) {
      if (availability.code == code) return availability;
    }
    return PostAvailability.unknown;
  }
}

/// Which request list the feed shows: the public feed of open requests
/// ('كل الطلبات') or the signed-in viewer's own requests ('طلباتي').
enum FeedScope { all, mine }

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

  /// Server-reported lifecycle state; null when the API does not send it.
  final PostAvailability? availability;

  /// The help the requester asked for; null on requests from older apps.
  final AssistanceKind? assistanceType;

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
    this.availability,
    this.assistanceType,
  });

  /// True when the server says this request is no longer taking help
  /// (matched, closed or fulfilled). Unknown/missing states are not hidden.
  bool get isKnownNotOpen =>
      availability == PostAvailability.matched ||
      availability == PostAvailability.closed ||
      availability == PostAvailability.fulfilled;

  String get categoryLabel {
    if (isAnonymous && anonymousCategory != null) {
      return anonymousCategory!.label;
    }
    final controlled = CategoryFilter.fromRaw(category);
    return controlled?.label ??
        (category.trim().isEmpty ? 'غير مصنف' : category);
  }

  /// Older anonymous requests were built from controlled choices only; newer
  /// ones carry their author's own title and description.
  bool get isStructuredAnonymous => isAnonymous && anonymousCategory != null;

  String get displayTitle {
    if (isStructuredAnonymous) return structuredSummary;
    if (isAnonymous && title.trim().isEmpty) return 'طلب مساعدة مجهول';
    return title;
  }

  /// Text written by the requester; empty for older structured requests.
  String get authoredDescription =>
      isStructuredAnonymous ? '' : description.trim();

  String get structuredSummary {
    final parts = <String>[
      if (anonymousCategory != null) anonymousCategory!.label,
      if (anonymousNeed != null) anonymousNeed!.label,
      if (anonymousQuantity != null) 'الكمية: ${anonymousQuantity!}',
    ];
    return parts.join(' • ');
  }
}
