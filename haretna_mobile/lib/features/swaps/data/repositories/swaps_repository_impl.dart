import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/network/api_failure.dart';
import '../../domain/entities/swap.dart';
import '../../domain/repositories/swaps_repository.dart';
import '../datasources/swaps_remote_data_source.dart';

final swapsRepositoryProvider = Provider<SwapsRepository>((ref) {
  return SwapsRepositoryImpl(
    ref.watch(swapsRemoteDataSourceProvider),
  );
});

class SwapsRepositoryImpl implements SwapsRepository {
  final SwapsRemoteDataSource _remote;

  SwapsRepositoryImpl(this._remote);

  Future<T> _guard<T>(Future<T> Function() action) async {
    try {
      return await action();
    } on DioException catch (error) {
      throw mapDioException(error);
    } on Failure {
      rethrow;
    } catch (_) {
      throw const ServerFailure(
        'تعذر إكمال العملية. لم يتم تأكيد نجاحها؛ أعد تحميل الحالة.',
      );
    }
  }

  @override
  Future<MySwaps> getMySwaps() => _guard(_remote.fetchMySwaps);

  @override
  Future<SwapSnapshot> getSwap(String id) => _guard(() => _remote.fetchSwap(id));

  @override
  Future<SwapSnapshot> createApplication({
    required String postId,
    DateTime? startDate,
    DateTime? dueDate,
    String? idempotencyKey,
  }) {
    return _guard(() => _remote.createApplication(
          postId: postId,
          startDate: startDate,
          dueDate: dueDate,
          idempotencyKey: idempotencyKey,
        ));
  }

  @override
  Future<SwapSnapshot> accept({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) {
    return _guard(() => _remote.accept(
          swapId: swapId,
          termsVersion: termsVersion,
          expectedVersion: expectedVersion,
        ));
  }

  @override
  Future<void> proposeTerms({
    required String swapId,
    required int expectedVersion,
    required AssistanceKind assistanceKind,
    required bool returnRequired,
    DateTime? plannedStartAt,
    DateTime? dueAt,
    required String conditions,
  }) {
    return _guard(() => _remote.proposeTerms(
          swapId: swapId,
          expectedVersion: expectedVersion,
          assistanceKind: assistanceKind.code,
          returnRequired: returnRequired,
          plannedStartAt: plannedStartAt,
          dueAt: dueAt,
          conditions: conditions,
        ));
  }

  @override
  Future<void> acknowledgeTerms({
    required String swapId,
    required int version,
    required int expectedVersion,
  }) {
    return _guard(() => _remote.acknowledgeTerms(
          swapId: swapId,
          version: version,
          expectedVersion: expectedVersion,
        ));
  }

  @override
  Future<void> handover({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) {
    return _guard(() => _remote.handover(
          swapId: swapId,
          termsVersion: termsVersion,
          expectedVersion: expectedVersion,
        ));
  }

  @override
  Future<void> fulfillment({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) {
    return _guard(() => _remote.fulfillment(
          swapId: swapId,
          termsVersion: termsVersion,
          expectedVersion: expectedVersion,
        ));
  }

  @override
  Future<void> withdraw({
    required String swapId,
    required int expectedVersion,
  }) {
    return _guard(() => _remote.withdraw(swapId, expectedVersion));
  }

  @override
  Future<void> decline({
    required String swapId,
    required int expectedVersion,
  }) {
    return _guard(() => _remote.decline(swapId, expectedVersion));
  }

  @override
  Future<void> cancel({
    required String swapId,
    required int expectedVersion,
  }) {
    return _guard(() => _remote.cancel(swapId, expectedVersion));
  }

  @override
  Future<void> reopen({
    required String swapId,
    required String postId,
  }) {
    return _guard(() => _remote.reopenPost(postId, swapId));
  }

  @override
  Future<DisclosureSnapshotResult> publishDisclosure({
    required String swapId,
    required DisclosureScope scope,
    String? meetingPoint,
  }) {
    return _guard(
      () => _remote.upsertDisclosure(
        swapId: swapId,
        scope: scope.code,
        meetingPoint: meetingPoint,
      ),
    );
  }

  @override
  Future<void> grantConsent({
    required String swapId,
    required DisclosureScope scope,
    required String snapshotId,
  }) {
    return _guard(() => _remote.grantConsent(
          swapId: swapId,
          scope: scope.code,
          snapshotId: snapshotId,
        ));
  }

  @override
  Future<void> revokeConsent({
    required String swapId,
    required DisclosureScope scope,
  }) {
    return _guard(
      () => _remote.revokeConsent(swapId: swapId, scope: scope.code),
    );
  }

  @override
  Future<CounterpartDisclosures> getCounterpartDisclosures(String swapId) {
    return _guard(() async {
      final raw = await _remote.fetchCounterpartDisclosures(swapId);
      return CounterpartDisclosures.fromJson(raw);
    });
  }

  @override
  Future<OwnDisclosures?> getOwnDisclosures(String swapId) async {
    try {
      final raw = await _remote.fetchOwnDisclosures(swapId);
      return OwnDisclosures.fromJson(raw);
    } on DioException catch (error) {
      if (error.response?.statusCode == 404) return null;
      throw mapDioException(error);
    } catch (_) {
      throw const ServerFailure('تعذر تحميل حالة المشاركة.');
    }
  }

  @override
  Future<void> rate({
    required String swapId,
    required int rating,
    String? comment,
  }) {
    return _guard(
      () => _remote.rate(swapId: swapId, rating: rating, comment: comment),
    );
  }

  @override
  Future<DisputeCase> openDispute(String swapId) {
    return _guard(() async {
      final raw = await _remote.openDispute(
        swapId: swapId,
        purpose: 'ADJUDICATION',
      );
      final dispute = DisputeCase.fromJson(raw);
      if (dispute == null) {
        throw const ServerFailure('تعذر تأكيد فتح النزاع على الخادم.');
      }
      return dispute;
    });
  }

  @override
  Future<DisputeCase> getDispute(String caseId) {
    return _guard(() async {
      final raw = await _remote.fetchDispute(caseId);
      final dispute = DisputeCase.fromJson(raw);
      if (dispute == null) {
        throw const ServerFailure('تعذر تحميل بيانات النزاع.');
      }
      return dispute;
    });
  }

  @override
  Future<void> addSubmission({
    required String caseId,
    required String redactedSummary,
  }) {
    return _guard(() => _remote.addSubmission(
          caseId: caseId,
          redactedSummary: redactedSummary,
        ));
  }

  @override
  Future<String> uploadEvidence({
    required String filePath,
    required String fileName,
  }) {
    return _guard(
      () => _remote.uploadCaseEvidence(filePath: filePath, fileName: fileName),
    );
  }

  @override
  Future<void> addEvidence({
    required String caseId,
    required String storedObjectId,
  }) {
    return _guard(() => _remote.addEvidence(
          caseId: caseId,
          storedObjectId: storedObjectId,
        ));
  }

  @override
  Future<({Uint8List bytes, String? mediaType})> readEvidence({
    required String caseId,
    required String evidenceId,
  }) {
    return _guard(
      () => _remote.readEvidence(caseId: caseId, evidenceId: evidenceId),
    );
  }

  @override
  Future<void> appeal({
    required String caseId,
    required String reason,
  }) {
    return _guard(() => _remote.appeal(caseId: caseId, reason: reason));
  }
}
