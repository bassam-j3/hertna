import '../../domain/entities/swap.dart';

class MySwapsModel extends MySwaps {
  const MySwapsModel({
    required super.asRequester,
    required super.asHelper,
  });

  factory MySwapsModel.fromJson(Map<String, dynamic> json) {
    List<SwapSnapshot> parse(Object? raw) {
      if (raw is! List) return const [];
      return raw
          .map(SwapSnapshot.fromJson)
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
