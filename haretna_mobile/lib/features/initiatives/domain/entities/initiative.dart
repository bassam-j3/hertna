enum InitiativeStatus {
  upcoming('UPCOMING', 'قادمة'),
  active('ACTIVE', 'جارية الآن'),
  completed('COMPLETED', 'مكتملة'),
  cancelled('CANCELLED', 'ملغاة'),
  unknown('', 'حالة غير معروفة');

  const InitiativeStatus(this.code, this.label);
  final String code;
  final String label;

  static InitiativeStatus fromCode(Object? code) => values.firstWhere(
        (value) => value.code == code,
        orElse: () => unknown,
      );

  bool get isOpen => this == upcoming || this == active;
}

class Initiative {
  final String id;
  final String title;
  final String description;
  final String categoryLabel;
  final InitiativeStatus status;
  final String? neighborhoodId;
  final String? neighborhoodLabel;
  final int participantCount;
  final int? capacity;
  final bool isJoined;
  final DateTime? startsAt;
  final DateTime? endsAt;
  final String? cancelReason;

  const Initiative({
    required this.id,
    required this.title,
    required this.description,
    required this.categoryLabel,
    required this.status,
    this.neighborhoodId,
    this.neighborhoodLabel,
    this.participantCount = 0,
    this.capacity,
    this.isJoined = false,
    this.startsAt,
    this.endsAt,
    this.cancelReason,
  });

  bool get isFull => capacity != null && participantCount >= capacity!;

  /// The server accepts joining and leaving only before the start.
  bool get canChangeMembership => status == InitiativeStatus.upcoming;
}
