import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/swaps_repository_impl.dart';
import '../../domain/entities/swap.dart';
import '../../domain/repositories/swaps_repository.dart';

class DisputeState {
  final DisputeCase? dispute;
  final bool isLoading;
  final bool isBusy;
  final String? errorMessage;
  final String? noticeMessage;
  final Uint8List? evidenceBytes;
  final String? evidenceMediaType;
  final String? evidenceId;

  const DisputeState({
    this.dispute,
    this.isLoading = false,
    this.isBusy = false,
    this.errorMessage,
    this.noticeMessage,
    this.evidenceBytes,
    this.evidenceMediaType,
    this.evidenceId,
  });

  DisputeState copyWith({
    DisputeCase? dispute,
    bool? isLoading,
    bool? isBusy,
    String? errorMessage,
    String? noticeMessage,
    Uint8List? evidenceBytes,
    String? evidenceMediaType,
    String? evidenceId,
    bool clearEvidence = false,
    bool clearMessages = false,
  }) {
    return DisputeState(
      dispute: dispute ?? this.dispute,
      isLoading: isLoading ?? this.isLoading,
      isBusy: isBusy ?? this.isBusy,
      errorMessage:
          clearMessages ? null : (errorMessage ?? this.errorMessage),
      noticeMessage:
          clearMessages ? null : (noticeMessage ?? this.noticeMessage),
      evidenceBytes: clearEvidence ? null : (evidenceBytes ?? this.evidenceBytes),
      evidenceMediaType:
          clearEvidence ? null : (evidenceMediaType ?? this.evidenceMediaType),
      evidenceId: clearEvidence ? null : (evidenceId ?? this.evidenceId),
    );
  }
}

final disputeControllerProvider = StateNotifierProvider.autoDispose
    .family<DisputeController, DisputeState, String>((ref, caseId) {
  ref.watch(sessionEpochProvider);
  final controller = DisputeController(
    repository: ref.watch(swapsRepositoryProvider),
    caseId: caseId,
  );
  controller.load();
  return controller;
});

class DisputeController extends StateNotifier<DisputeState> {
  final SwapsRepository repository;
  final String caseId;

  DisputeController({
    required this.repository,
    required this.caseId,
  }) : super(const DisputeState());

  Future<void> load() async {
    state = state.copyWith(
      isLoading: state.dispute == null,
      clearMessages: true,
    );
    try {
      final dispute = await repository.getDispute(caseId);
      if (!mounted) return;
      state = state.copyWith(dispute: dispute, isLoading: false);
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: failure.message);
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(
        isLoading: false,
        errorMessage: 'تعذر تحميل النزاع.',
      );
    }
  }

  Future<bool> _run(
    Future<void> Function() action, {
    required String successMessage,
    bool reload = true,
  }) async {
    if (state.isBusy) return false;
    state = state.copyWith(
      isBusy: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      await action();
      DisputeCase? dispute;
      if (reload) {
        try {
          dispute = await repository.getDispute(caseId);
        } catch (_) {
          // The command may have succeeded even when the follow-up read fails.
        }
      }
      if (!mounted) return true;
      state = state.copyWith(
        dispute: dispute,
        isBusy: false,
        noticeMessage: dispute == null && reload
            ? '$successMessage تعذر تحديث العرض؛ أعد المحاولة.'
            : successMessage,
      );
      return true;
    } on ConflictFailure catch (failure) {
      await load();
      if (!mounted) return false;
      state = state.copyWith(isBusy: false, errorMessage: failure.message);
      return false;
    } on Failure catch (failure) {
      if (!mounted) return false;
      state = state.copyWith(isBusy: false, errorMessage: failure.message);
      return false;
    } catch (_) {
      if (!mounted) return false;
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'تعذر إكمال الإجراء. لم يتم تأكيد أي تغيير.',
      );
      return false;
    }
  }

  Future<bool> addSubmission(String summary) async {
    return _run(
      () => repository.addSubmission(
        caseId: caseId,
        redactedSummary: summary.trim(),
      ),
      successMessage: 'تم تسجيل إفادتك في النزاع.',
    );
  }

  Future<bool> addEvidence({
    required String filePath,
    required String fileName,
  }) async {
    return _run(
      () async {
        final storedObjectId = await repository.uploadEvidence(
          filePath: filePath,
          fileName: fileName,
        );
        await repository.addEvidence(
          caseId: caseId,
          storedObjectId: storedObjectId,
        );
      },
      successMessage: 'تم رفع الدليل وإرفاقه بالنزاع بشكل خاص.',
    );
  }

  Future<bool> submitAppeal(String reason) async {
    return _run(
      () => repository.appeal(caseId: caseId, reason: reason.trim()),
      successMessage: 'تم تسجيل استئنافك ضمن المدة المحددة.',
    );
  }

  Future<void> viewEvidence(DisputeEvidence evidence) async {
    if (state.isBusy) return;
    state = state.copyWith(
      isBusy: true,
      errorMessage: null,
      clearEvidence: true,
    );
    try {
      final result = await repository.readEvidence(
        caseId: caseId,
        evidenceId: evidence.id,
      );
      if (!mounted) return;
      state = state.copyWith(
        isBusy: false,
        evidenceBytes: result.bytes,
        evidenceMediaType: result.mediaType,
        evidenceId: evidence.id,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(isBusy: false, errorMessage: failure.message);
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'تعذر عرض الدليل. لا يتم تخزين نسخة محلية منه.',
      );
    }
  }

  void closeEvidence() {
    state = state.copyWith(clearEvidence: true);
  }
}
