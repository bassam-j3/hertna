import 'dart:typed_data';

import '../entities/swap.dart';

abstract class SwapsRepository {
  Future<MySwaps> getMySwaps();

  Future<SwapSnapshot> getSwap(String id);

  Future<SwapSnapshot> createApplication({
    required String postId,
    DateTime? startDate,
    DateTime? dueDate,
    String? idempotencyKey,
  });

  Future<SwapSnapshot> accept({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  });

  Future<void> proposeTerms({
    required String swapId,
    required int expectedVersion,
    required AssistanceKind assistanceKind,
    required bool returnRequired,
    DateTime? plannedStartAt,
    DateTime? dueAt,
    required String conditions,
  });

  Future<void> acknowledgeTerms({
    required String swapId,
    required int version,
    required int expectedVersion,
  });

  Future<void> handover({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  });

  Future<void> fulfillment({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  });

  Future<void> withdraw({
    required String swapId,
    required int expectedVersion,
  });

  Future<void> decline({
    required String swapId,
    required int expectedVersion,
  });

  Future<void> cancel({
    required String swapId,
    required int expectedVersion,
  });

  Future<void> reopen({
    required String swapId,
    required String postId,
  });

  Future<DisclosureSnapshotResult> publishDisclosure({
    required String swapId,
    required DisclosureScope scope,
    String? meetingPoint,
  });

  Future<void> grantConsent({
    required String swapId,
    required DisclosureScope scope,
    required String snapshotId,
  });

  Future<void> revokeConsent({
    required String swapId,
    required DisclosureScope scope,
  });

  Future<CounterpartDisclosures> getCounterpartDisclosures(String swapId);

  /// The caller's own current grants on [swapId]; null when the server does
  /// not offer this read (older API), so the screen falls back to what was
  /// shared in this session.
  Future<OwnDisclosures?> getOwnDisclosures(String swapId);

  Future<void> rate({
    required String swapId,
    required int rating,
    String? comment,
  });

  Future<DisputeCase> openDispute(String swapId);

  Future<DisputeCase> getDispute(String caseId);

  Future<void> addSubmission({
    required String caseId,
    required String redactedSummary,
  });

  Future<String> uploadEvidence({
    required String filePath,
    required String fileName,
  });

  Future<void> addEvidence({
    required String caseId,
    required String storedObjectId,
  });

  Future<({Uint8List bytes, String? mediaType})> readEvidence({
    required String caseId,
    required String evidenceId,
  });

  Future<void> appeal({
    required String caseId,
    required String reason,
  });
}
