import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/network/api_client.dart';
import '../../../../core/network/photo_part.dart';
import '../../domain/entities/swap.dart';
import '../models/swap_model.dart';

final swapsRemoteDataSourceProvider = Provider<SwapsRemoteDataSource>((ref) {
  return SwapsRemoteDataSource(ref.watch(apiClientProvider));
});

/// Exact participant-facing exchange, consent, rating, dispute and evidence
/// calls. No admin/moderation endpoint is present in this client.
class SwapsRemoteDataSource {
  final Dio _dio;

  SwapsRemoteDataSource(this._dio);

  Future<MySwapsModel> fetchMySwaps() async {
    final response = await _dio.get<Map<String, dynamic>>(ApiEndpoints.mySwaps);
    final data = response.data;
    if (data == null) throw StateError('EMPTY_SWAPS');
    return MySwapsModel.fromJson(data);
  }

  Future<SwapSnapshot> fetchSwap(String id) async {
    final response =
        await _dio.get<Map<String, dynamic>>(ApiEndpoints.swapDetail(id));
    final data = response.data;
    final model = SwapSnapshot.fromJson(data);
    if (model == null) throw StateError('EMPTY_SWAP');
    return model;
  }

  Future<SwapSnapshot> createApplication({
    required String postId,
    DateTime? startDate,
    DateTime? dueDate,
    String? actionType,
    String? idempotencyKey,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swaps,
      data: {
        'postId': postId,
        if (startDate != null) 'startDate': startDate.toUtc().toIso8601String(),
        if (dueDate != null) 'dueDate': dueDate.toUtc().toIso8601String(),
        if (actionType != null) 'actionType': actionType,
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      },
    );
    final model = SwapSnapshot.fromJson(response.data);
    if (model == null) throw StateError('EMPTY_SWAP');
    return model;
  }

  Future<SwapSnapshot> accept({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapAccept(swapId),
      data: {
        'termsVersion': termsVersion,
        'expectedVersion': expectedVersion,
      },
    );
    final model = SwapSnapshot.fromJson(response.data);
    if (model == null) throw StateError('EMPTY_SWAP');
    return model;
  }

  Future<void> proposeTerms({
    required String swapId,
    required int expectedVersion,
    required String assistanceKind,
    required bool returnRequired,
    DateTime? plannedStartAt,
    DateTime? dueAt,
    required String conditions,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapTerms(swapId),
      data: {
        'expectedVersion': expectedVersion,
        'assistanceKind': assistanceKind,
        'returnRequired': returnRequired,
        if (plannedStartAt != null)
          'plannedStartAt': plannedStartAt.toUtc().toIso8601String(),
        if (dueAt != null) 'dueAt': dueAt.toUtc().toIso8601String(),
        'conditions': conditions,
      },
    );
  }

  Future<void> acknowledgeTerms({
    required String swapId,
    required int version,
    required int expectedVersion,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapAcknowledgment(swapId, version),
      data: {
        'expectedVersion': expectedVersion,
        'statementReference': 'mobile-ack',
      },
    );
  }

  Future<void> handover({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapHandover(swapId),
      data: {
        'termsVersion': termsVersion,
        'expectedVersion': expectedVersion,
        'statementReference': 'mobile-handover',
      },
    );
  }

  Future<void> fulfillment({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapFulfillment(swapId),
      data: {
        'termsVersion': termsVersion,
        'expectedVersion': expectedVersion,
        'statementReference': 'mobile-fulfillment',
      },
    );
  }

  Future<void> withdraw(String swapId, int expectedVersion) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapWithdraw(swapId),
      data: {'expectedVersion': expectedVersion, 'reason': 'USER_WITHDREW'},
    );
  }

  Future<void> decline(String swapId, int expectedVersion) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapDecline(swapId),
      data: {'expectedVersion': expectedVersion, 'reason': 'USER_DECLINED'},
    );
  }

  Future<void> cancel(String swapId, int expectedVersion) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapCancel(swapId),
      data: {'expectedVersion': expectedVersion, 'reason': 'USER_CANCELLED'},
    );
  }

  Future<void> reopenPost(String postId, String cancelledSwapId) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.postReopen(postId),
      data: {'cancelledSwapId': cancelledSwapId},
    );
  }

  Future<DisclosureSnapshotModel> upsertDisclosure({
    required String swapId,
    required String scope,
    String? meetingPoint,
  }) async {
    final response = await _dio.put<Map<String, dynamic>>(
      ApiEndpoints.swapDisclosure(swapId, scope),
      data: {
        if (scope == 'MEETING_POINT') 'snapshot': meetingPoint,
      },
    );
    final data = response.data;
    final id = data?['id'];
    final version = data?['version'];
    if (id is! String || id.isEmpty || version is! num) {
      throw StateError('EMPTY_DISCLOSURE');
    }
    return DisclosureSnapshotModel(
      snapshotId: id,
      version: version.toInt(),
    );
  }

  Future<void> grantConsent({
    required String swapId,
    required String scope,
    required String snapshotId,
  }) async {
    await _dio.put<Map<String, dynamic>>(
      ApiEndpoints.swapConsent(swapId, scope),
      data: {'snapshotId': snapshotId},
    );
  }

  Future<void> revokeConsent({
    required String swapId,
    required String scope,
  }) async {
    await _dio.delete<Map<String, dynamic>>(
      ApiEndpoints.swapConsent(swapId, scope),
      data: {'reason': 'USER_REVOKED'},
    );
  }

  Future<Map<String, dynamic>> fetchCounterpartDisclosures(String swapId) async {
    final response = await _dio.get<Map<String, dynamic>>(
      ApiEndpoints.swapCounterpartDisclosures(swapId),
    );
    return response.data ?? <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchOwnDisclosures(String swapId) async {
    final response = await _dio.get<Map<String, dynamic>>(
      ApiEndpoints.swapMyDisclosures(swapId),
    );
    return response.data ?? <String, dynamic>{};
  }

  Future<void> rate({
    required String swapId,
    required int rating,
    String? comment,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.ratings,
      data: {
        'swapId': swapId,
        'rating': rating,
        if (comment != null && comment.trim().isNotEmpty)
          'comment': comment.trim(),
      },
    );
  }

  Future<Map<String, dynamic>> openDispute({
    required String swapId,
    required String purpose,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.swapDisputes(swapId),
      data: {'purpose': purpose},
    );
    final data = response.data;
    if (data == null) throw StateError('EMPTY_DISPUTE');
    return data;
  }

  Future<Map<String, dynamic>> fetchDispute(String caseId) async {
    final response = await _dio.get<Map<String, dynamic>>(
      ApiEndpoints.disputeDetail(caseId),
    );
    final data = response.data;
    if (data == null) throw StateError('EMPTY_DISPUTE');
    return data;
  }

  Future<void> addSubmission({
    required String caseId,
    required String redactedSummary,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.disputeSubmissions(caseId),
      data: {
        'purpose': 'ADJUDICATION',
        'visibility': 'SHARED',
        'redactedSummary': redactedSummary,
        'statementReference': 'mobile-submission',
        'source': 'SELF',
      },
    );
  }

  Future<void> addEvidence({
    required String caseId,
    required String storedObjectId,
    String? submissionId,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.disputeEvidence(caseId),
      data: {
        'storedObjectId': storedObjectId,
        'variant': 'ORIGINAL',
        'visibility': 'REDACTED',
        'purpose': 'EVIDENCE_REVIEW',
        'readPurpose': 'EVIDENCE_REVIEW',
        if (submissionId != null) 'submissionId': submissionId,
      },
    );
  }

  Future<String> uploadCaseEvidence({
    required String filePath,
    required String fileName,
  }) async {
    final form = FormData.fromMap({
      'visibility': 'PRIVATE',
      'purpose': 'CASE_EVIDENCE',
      'file': await photoPart(filePath),
    });
    final response = await _dio.post<Map<String, dynamic>>(
      '/uploads',
      data: form,
    );
    final storedObjectId = response.data?['storedObjectId'];
    if (storedObjectId is! String || storedObjectId.isEmpty) {
      throw StateError('EMPTY_UPLOAD');
    }
    return storedObjectId;
  }

  Future<({Uint8List bytes, String? mediaType})> readEvidence({
    required String caseId,
    required String evidenceId,
  }) async {
    final response = await _dio.get<List<int>>(
      '${ApiEndpoints.disputeEvidence(caseId)}/$evidenceId',
      options: Options(responseType: ResponseType.bytes),
    );
    final data = response.data;
    if (data == null) throw StateError('EMPTY_EVIDENCE');
    return (
      bytes: Uint8List.fromList(data),
      mediaType: response.headers.value('content-type'),
    );
  }

  Future<void> appeal({
    required String caseId,
    required String reason,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.disputeAppeal(caseId),
      data: {
        'reason': reason.trim(),
        'source': 'SELF',
        'statementReference': 'mobile-appeal',
      },
    );
  }
}
