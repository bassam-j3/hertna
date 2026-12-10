import '../../domain/entities/swap.dart';

class SwapModel extends SwapSnapshot {
  const SwapModel({
    required super.id,
    required super.title,
    required super.status,
    required super.version,
    required super.myRole,
    required super.terms,
    required super.proposedTerms,
    required super.confirmationState,
    required super.caseHold,
    required super.allowedActions,
    required super.termsHistory,
    super.createdAt,
    super.updatedAt,
  });

  static SwapModel? fromJson(Object? raw) {
    final snapshot = SwapSnapshot.fromJson(raw);
    if (snapshot == null) return null;
    return SwapModel(
      id: snapshot.id,
      title: snapshot.title,
      status: snapshot.status,
      version: snapshot.version,
      myRole: snapshot.myRole,
      terms: snapshot.terms,
      proposedTerms: snapshot.proposedTerms,
      confirmationState: snapshot.confirmationState,
      caseHold: snapshot.caseHold,
      allowedActions: snapshot.allowedActions,
      termsHistory: snapshot.termsHistory,
      createdAt: snapshot.createdAt,
      updatedAt: snapshot.updatedAt,
    );
  }
}

class MySwapsModel extends MySwaps {
  const MySwapsModel({
    required super.asRequester,
    required super.asHelper,
  });

  factory MySwapsModel.fromJson(Map<String, dynamic> json) {
    List<SwapSnapshot> parse(Object? raw) {
      if (raw is! List) return const [];
      return raw
          .map(SwapModel.fromJson)
          .whereType<SwapSnapshot>()
          .toList(growable: false);
    }

    return MySwapsModel(
      asRequester: parse(json['asBorrower']),
      asHelper: parse(json['asLender']),
    );
  }
}

class DisclosureSnapshotModel extends DisclosureSnapshotResult {
  const DisclosureSnapshotModel({
    required super.snapshotId,
    required super.version,
  });
}
