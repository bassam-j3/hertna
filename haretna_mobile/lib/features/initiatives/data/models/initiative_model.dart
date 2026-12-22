import '../../domain/entities/initiative.dart';

class InitiativeModel extends Initiative {
  const InitiativeModel({
    required super.id,
    required super.title,
    required super.description,
    required super.categoryLabel,
    required super.status,
    super.neighborhoodId,
    super.neighborhoodLabel,
    super.participantCount,
    super.capacity,
    super.isJoined,
    super.startsAt,
    super.endsAt,
    super.cancelReason,
  });

  factory InitiativeModel.fromJson(Map<String, dynamic> json) {
    String text(Object? value) => value is String ? value.trim() : '';
    DateTime? date(Object? value) =>
        value is String ? DateTime.tryParse(value) : null;
    final hood = json['neighborhood'];
    final hoodLabel = hood is Map
        ? [text(hood['name']), text(hood['city'])]
            .where((part) => part.isNotEmpty)
            .join('، ')
        : '';
    final capacity = json['capacity'];
    final count = json['participantCount'];
    final reason = text(json['cancelReason']);
    return InitiativeModel(
      id: text(json['id']),
      title: text(json['title']),
      description: text(json['description']),
      categoryLabel: _categories[json['category']] ?? 'مبادرة عامة',
      status: InitiativeStatus.fromCode(json['status']),
      neighborhoodId: hood is Map ? text(hood['id']) : null,
      neighborhoodLabel: hoodLabel.isEmpty ? null : hoodLabel,
      participantCount: count is num ? count.toInt() : 0,
      capacity: capacity is num && capacity > 0 ? capacity.toInt() : null,
      isJoined: json['myMembership'] == 'JOINED',
      startsAt: date(json['scheduledStartAt']),
      endsAt: date(json['scheduledEndAt']),
      cancelReason: reason.isEmpty ? null : reason,
    );
  }

  static const Map<String, String> _categories = {
    'CLEANUP': 'تنظيف',
    'FOOD': 'طعام',
    'MAINTENANCE': 'صيانة',
    'CHARITY': 'عمل خيري',
    'GENERAL': 'مبادرة عامة',
  };
}
