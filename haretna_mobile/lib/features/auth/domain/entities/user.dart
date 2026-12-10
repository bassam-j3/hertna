class User {
  final String id;
  final String name;
  final String? phone;
  final String? city;
  final String? neighborhood;
  final String? avatar;
  final String? bio;
  final bool? isVerified;
  final bool phoneVerified;
  final DateTime? joinedDate;
  final String accountStatus;
  final List<String> warnings;
  final String userType;
  final double? ratingAverage;
  final int ratingCount;
  final int completedHelpCount;
  final String role;
  final String? admission;
  final String? neighborhoodId;
  final List<String> committeeNeighborhoodIds;
  final int postsCount;
  final int givenRatingsCount;
  final int receivedRatingsCount;

  const User({
    required this.id,
    required this.name,
    this.phone,
    this.city,
    this.neighborhood,
    this.avatar,
    this.bio,
    this.isVerified,
    this.phoneVerified = false,
    this.joinedDate,
    this.accountStatus = 'ACTIVE',
    this.warnings = const [],
    this.userType = 'user',
    this.ratingAverage,
    this.ratingCount = 0,
    this.completedHelpCount = 0,
    this.role = 'user',
    this.admission,
    this.neighborhoodId,
    this.committeeNeighborhoodIds = const [],
    this.postsCount = 0,
    this.givenRatingsCount = 0,
    this.receivedRatingsCount = 0,
  });

  bool get isSuperAdmin => role == 'super_admin';

  bool get isCommittee => role == 'committee' || isSuperAdmin;

  bool get isRegularUser => role == 'user';

  bool get hasVerifiedPhone => phoneVerified || isVerified == true;

  User copyWith({
    String? name,
    String? phone,
    String? city,
    String? neighborhood,
    String? avatar,
    String? bio,
    String? role,
    String? admission,
    String? neighborhoodId,
    String? accountStatus,
    double? ratingAverage,
    int? ratingCount,
    int? completedHelpCount,
    int? postsCount,
    int? givenRatingsCount,
    int? receivedRatingsCount,
  }) {
    return User(
      id: id,
      name: name ?? this.name,
      phone: phone ?? this.phone,
      city: city ?? this.city,
      neighborhood: neighborhood ?? this.neighborhood,
      avatar: avatar ?? this.avatar,
      bio: bio ?? this.bio,
      isVerified: isVerified,
      phoneVerified: phoneVerified,
      joinedDate: joinedDate,
      accountStatus: accountStatus ?? this.accountStatus,
      warnings: warnings,
      userType: userType,
      ratingAverage: ratingAverage ?? this.ratingAverage,
      ratingCount: ratingCount ?? this.ratingCount,
      completedHelpCount: completedHelpCount ?? this.completedHelpCount,
      role: role ?? this.role,
      admission: admission ?? this.admission,
      neighborhoodId: neighborhoodId ?? this.neighborhoodId,
      committeeNeighborhoodIds: committeeNeighborhoodIds,
      postsCount: postsCount ?? this.postsCount,
      givenRatingsCount: givenRatingsCount ?? this.givenRatingsCount,
      receivedRatingsCount: receivedRatingsCount ?? this.receivedRatingsCount,
    );
  }
}
