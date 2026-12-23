import '../../domain/entities/user.dart';

class UserModel extends User {
  const UserModel({
    required super.id,
    required super.name,
    super.phone,
    super.city,
    super.neighborhood,
    super.avatar,
    super.bio,
    super.isVerified,
    super.phoneVerified,
    super.joinedDate,
    super.accountStatus,
    super.warnings,
    super.userType,
    super.ratingAverage,
    super.ratingCount,
    super.completedHelpCount,
    super.role,
    super.admission,
    super.neighborhoodId,
    super.committeeNeighborhoodIds,
    super.postsCount,
    super.givenRatingsCount,
    super.receivedRatingsCount,
    super.verificationStatus,
    super.verificationReason,
  });

  factory UserModel.fromJson(
    Map<String, dynamic> json, {
    User? fallback,
  }) {
    final capabilities = json['capabilities'];
    final capabilityMap =
        capabilities is Map<String, dynamic> ? capabilities : const <String, dynamic>{};
    final committeeAssignments = json['committeeAssignments'];
    final committeeIds = <String>[];
    if (committeeAssignments is List) {
      for (final row in committeeAssignments) {
        if (row is Map<String, dynamic> && row['neighborhoodId'] is String) {
          committeeIds.add(row['neighborhoodId'] as String);
        }
      }
    }
    if (committeeIds.isEmpty && capabilityMap['committeeNeighborhoodIds'] is List) {
      for (final row in capabilityMap['committeeNeighborhoodIds'] as List) {
        if (row is String && row.isNotEmpty) committeeIds.add(row);
      }
    }

    final counts = json['_count'];
    final countMap = counts is Map<String, dynamic> ? counts : const {};

    return UserModel(
      id: _string(json, 'id') ?? fallback?.id ?? '',
      name: _string(json, 'name') ?? fallback?.name ?? '',
      phone: _nullableString(json, 'phone', fallback?.phone),
      city: _nullableString(json, 'city', fallback?.city),
      neighborhood:
          _nullableString(json, 'neighborhood', fallback?.neighborhood),
      avatar: _nullableString(json, 'avatar', fallback?.avatar),
      bio: _nullableString(json, 'bio', fallback?.bio),
      isVerified: _nullableBool(json, 'isVerified', fallback?.isVerified),
      phoneVerified:
          _bool(json, 'phoneVerified') ?? fallback?.phoneVerified ?? false,
      joinedDate: _date(json['joinedDate']) ?? fallback?.joinedDate,
      accountStatus: _string(json, 'accountStatus') ??
          _string(json, 'status') ??
          fallback?.accountStatus ??
          'ACTIVE',
      warnings: _warnings(json['warnings']) ?? fallback?.warnings ?? const [],
      userType: _string(json, 'userType') ?? fallback?.userType ?? 'user',
      ratingAverage:
          _double(json['ratingAverage']) ?? fallback?.ratingAverage,
      ratingCount: _int(json['ratingCount']) ?? fallback?.ratingCount ?? 0,
      completedHelpCount:
          _int(json['completedHelpCount']) ?? fallback?.completedHelpCount ?? 0,
      role: _string(json, 'role') ??
          _string(capabilityMap, 'role') ??
          fallback?.role ??
          'user',
      admission: _nullableString(json, 'admission', fallback?.admission),
      neighborhoodId: _nullableString(
        json,
        'neighborhoodId',
        fallback?.neighborhoodId,
      ),
      committeeNeighborhoodIds:
          committeeIds.isNotEmpty ? committeeIds : fallback?.committeeNeighborhoodIds ?? const [],
      postsCount:
          _int(countMap['posts']) ?? fallback?.postsCount ?? 0,
      givenRatingsCount:
          _int(countMap['givenRatings']) ?? fallback?.givenRatingsCount ?? 0,
      receivedRatingsCount:
          _int(countMap['receivedRatings']) ?? fallback?.receivedRatingsCount ?? 0,
      verificationStatus: _string(json, 'verificationStatus') ??
          fallback?.verificationStatus ??
          'VERIFIED',
      verificationReason: _nullableString(
        json,
        'verificationReason',
        fallback?.verificationReason,
      ),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'avatar': avatar,
      'city': city,
      'neighborhood': neighborhood,
      'phone': phone,
      'bio': bio,
      'isVerified': isVerified,
      'joinedDate': joinedDate?.toIso8601String(),
      'phoneVerified': phoneVerified,
      'status': accountStatus,
      'accountStatus': accountStatus,
      'warnings': warnings,
      'userType': userType,
      'ratingAverage': ratingAverage,
      'ratingCount': ratingCount,
      'completedHelpCount': completedHelpCount,
      'role': role,
      'admission': admission,
      'neighborhoodId': neighborhoodId,
      'committeeNeighborhoodIds': committeeNeighborhoodIds,
      'verificationStatus': verificationStatus,
      'verificationReason': verificationReason,
      '_count': {
        'posts': postsCount,
        'givenRatings': givenRatingsCount,
        'receivedRatings': receivedRatingsCount,
      },
    };
  }

  static String? _string(Map<String, dynamic> json, String key) {
    final value = json[key];
    if (value is String && value.trim().isNotEmpty) return value;
    return null;
  }

  static String? _nullableString(
    Map<String, dynamic> json,
    String key,
    String? fallback,
  ) {
    if (!json.containsKey(key)) return fallback;
    final value = json[key];
    if (value is String) return value;
    return null;
  }

  static bool? _bool(Map<String, dynamic> json, String key) {
    final value = json[key];
    return value is bool ? value : null;
  }

  static bool? _nullableBool(
    Map<String, dynamic> json,
    String key,
    bool? fallback,
  ) {
    if (!json.containsKey(key)) return fallback;
    final value = json[key];
    return value is bool ? value : null;
  }

  static int? _int(dynamic value) {
    if (value is int) return value;
    if (value is num) return value.toInt();
    return null;
  }

  static double? _double(dynamic value) {
    if (value is num) return value.toDouble();
    return null;
  }

  static DateTime? _date(dynamic value) {
    if (value is String) return DateTime.tryParse(value);
    return null;
  }

  static List<String>? _warnings(dynamic value) {
    if (value is! List) return null;
    final warnings = <String>[];
    for (final row in value) {
      if (row is String && row.trim().isNotEmpty) {
        warnings.add(row);
      } else if (row is Map && row['message'] is String) {
        warnings.add(row['message'] as String);
      }
    }
    return warnings;
  }
}
