import '../../../swaps/domain/entities/swap.dart' show AssistanceKind;
import '../../domain/entities/neighborhood.dart';
import '../../domain/entities/post.dart';

class PostModel extends Post {
  const PostModel({
    required super.id,
    required super.title,
    required super.description,
    required super.category,
    required super.urgent,
    required super.location,
    super.image,
    required super.isAnonymous,
    super.tags,
    super.createdAt,
    super.updatedAt,
    super.anonymousCategory,
    super.anonymousNeed,
    super.anonymousQuantity,
    super.user,
    super.neighborhood,
    super.distanceBand,
    super.viewerIsOwner,
    super.availability,
    super.assistanceType,
  });

  factory PostModel.fromJson(Map<String, dynamic> json) {
    final rawUser = json['user'];
    final rawNeighborhood = json['neighborhood'];
    return PostModel(
      id: json['id'] is String ? json['id'] as String : '',
      title: json['title'] is String ? json['title'] as String : '',
      description:
          json['description'] is String ? json['description'] as String : '',
      category: json['category'] is String ? json['category'] as String : '',
      urgent: json['urgent'] == true,
      location: json['location'] is String ? json['location'] as String : '',
      image: json['image'] is String ? json['image'] as String : null,
      isAnonymous: json['isAnonymous'] == true,
      tags: json['tags'] is List
          ? (json['tags'] as List).whereType<String>().toList(growable: false)
          : const [],
      createdAt: _date(json['createdAt']),
      updatedAt: _date(json['updatedAt']),
      anonymousCategory: NeedCategory.fromCode(
        json['anonymousCategoryCode'] is String
            ? json['anonymousCategoryCode'] as String
            : null,
      ),
      anonymousNeed: NeedKind.fromCode(
        json['anonymousNeedCode'] is String
            ? json['anonymousNeedCode'] as String
            : null,
      ),
      anonymousQuantity: json['anonymousQuantity'] is num
          ? (json['anonymousQuantity'] as num).toInt()
          : null,
      // An anonymous request never carries a requester identity on mobile,
      // even if a payload unexpectedly includes one.
      user: json['isAnonymous'] != true && rawUser is Map<String, dynamic>
          ? PostAuthor(
              id: rawUser['id'] is String ? rawUser['id'] as String : '',
              name: rawUser['name'] is String ? rawUser['name'] as String : '',
              avatar: rawUser['avatar'] is String
                  ? rawUser['avatar'] as String
                  : null,
              neighborhood: rawUser['neighborhood'] is String
                  ? rawUser['neighborhood'] as String
                  : null,
            )
          : null,
      neighborhood: rawNeighborhood is Map<String, dynamic>
          ? PublicNeighborhood(
              id: rawNeighborhood['id'] is String
                  ? rawNeighborhood['id'] as String
                  : '',
              city: rawNeighborhood['city'] is String
                  ? rawNeighborhood['city'] as String
                  : '',
              name: rawNeighborhood['name'] is String
                  ? rawNeighborhood['name'] as String
                  : '',
              slug: rawNeighborhood['slug'] is String
                  ? rawNeighborhood['slug'] as String
                  : '',
            )
          : null,
      distanceBand: DistanceBand.fromWire(
        json['distanceBand'] is String ? json['distanceBand'] as String : null,
      ),
      viewerIsOwner: json['viewerIsOwner'] == true,
      availability: PostAvailability.fromWire(json['availability']),
      assistanceType: json['assistanceType'] is String
          ? AssistanceKind.fromWire(json['assistanceType'] as String)
          : null,
    );
  }

  static DateTime? _date(dynamic value) {
    if (value is String) return DateTime.tryParse(value);
    return null;
  }
}

class NeighborhoodModel extends Neighborhood {
  const NeighborhoodModel({
    required super.id,
    required super.city,
    required super.name,
    required super.slug,
    super.centroidLat,
    super.centroidLng,
  });

  factory NeighborhoodModel.fromJson(Map<String, dynamic> json) {
    return NeighborhoodModel(
      id: json['id'] is String ? json['id'] as String : '',
      city: json['city'] is String ? json['city'] as String : '',
      name: json['name'] is String ? json['name'] as String : '',
      slug: json['slug'] is String ? json['slug'] as String : '',
      centroidLat: json['centroidLat'] is num
          ? (json['centroidLat'] as num).toDouble()
          : null,
      centroidLng: json['centroidLng'] is num
          ? (json['centroidLng'] as num).toDouble()
          : null,
    );
  }
}
