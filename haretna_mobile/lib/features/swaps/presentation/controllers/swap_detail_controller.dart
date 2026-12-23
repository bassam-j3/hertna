import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/swaps_repository_impl.dart';
import '../../domain/entities/swap.dart';
import '../../domain/repositories/swaps_repository.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../posts/presentation/controllers/posts_controller.dart';
import 'swaps_controller.dart';

class SwapDetailState {
  final SwapSnapshot? swap;
  final bool isLoading;
  final bool isBusy;
  final bool disclosuresLoading;
  final CounterpartDisclosures? counterpartDisclosures;
  final String? errorMessage;
  final String? noticeMessage;

  /// What the viewer currently shares with the counterpart, per scope.
  final OwnDisclosures ownDisclosures;

  /// False while the server's own-grant state is unknown (not loaded yet, or
  /// an older API without the read): revoke then stays available for every
  /// scope, because a grant from an earlier visit may exist.
  final bool ownDisclosuresKnown;

  /// The scope whose share/revoke request is in flight.
  final DisclosureScope? busyScope;

  const SwapDetailState({
    this.swap,
    this.isLoading = false,
    this.isBusy = false,
    this.disclosuresLoading = false,
    this.counterpartDisclosures,
    this.errorMessage,
    this.noticeMessage,
    this.ownDisclosures = OwnDisclosures.empty,
    this.ownDisclosuresKnown = false,
    this.busyScope,
  });

  /// The request id used for reopening. It comes from the requester's own
  /// exchange snapshot and is only offered while the server allows reopen.
  String? get reopenPostId {
    final current = swap;
    if (current == null || !current.can(SwapAction.reopen)) return null;
    return current.postId;
  }

  SwapDetailState copyWith({
    SwapSnapshot? swap,
    bool? isLoading,
    bool? isBusy,
    bool? disclosuresLoading,
    CounterpartDisclosures? counterpartDisclosures,
    String? errorMessage,
    String? noticeMessage,
    OwnDisclosures? ownDisclosures,
    bool? ownDisclosuresKnown,
    DisclosureScope? busyScope,
    bool clearBusyScope = false,
    bool clearError = false,
    bool clearNotice = false,
    bool clearDisclosures = false,
  }) {
    return SwapDetailState(
      swap: swap ?? this.swap,
      isLoading: isLoading ?? this.isLoading,
      isBusy: isBusy ?? this.isBusy,
      disclosuresLoading: disclosuresLoading ?? this.disclosuresLoading,
      counterpartDisclosures: clearDisclosures
          ? null
          : (counterpartDisclosures ?? this.counterpartDisclosures),
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      noticeMessage: clearNotice ? null : (noticeMessage ?? this.noticeMessage),
      ownDisclosures: ownDisclosures ?? this.ownDisclosures,
      ownDisclosuresKnown: ownDisclosuresKnown ?? this.ownDisclosuresKnown,
      busyScope: clearBusyScope ? null : (busyScope ?? this.busyScope),
    );
  }
}

final swapDetailControllerProvider = StateNotifierProvider.autoDispose
    .family<SwapDetailController, SwapDetailState, String>((ref, swapId) {
  ref.watch(sessionEpochProvider);
  final controller = SwapDetailController(
    repository: ref.watch(swapsRepositoryProvider),
    swapId: swapId,
    onListChanged: () {
      ref.invalidate(swapsControllerProvider);
      // An exchange mutation can take its request out of the OPEN state;
      // refresh an already-open Home feed so it never lingers there.
      if (ref.exists(postsControllerProvider)) {
        ref.read(postsControllerProvider.notifier).refresh();
      }
      // A completed exchange or a rating can change the profile numbers.
      ref.read(authControllerProvider.notifier).refreshUser();
    },
  );
  controller.load();
  return controller;
});

class SwapDetailController extends StateNotifier<SwapDetailState> {
  final SwapsRepository repository;
  final String swapId;
  final void Function() onListChanged;

  SwapDetailController({
    required this.repository,
    required this.swapId,
    required this.onListChanged,
  }) : super(const SwapDetailState());

  SwapSnapshot? get swap => state.swap;

  Future<void> load() async {
    state = state.copyWith(
      isLoading: state.swap == null,
      clearError: true,
      clearNotice: true,
    );
    try {
      final swap = await repository.getSwap(swapId);
      if (!mounted) return;
      state = state.copyWith(
        swap: swap,
        isLoading: false,
      );
      if (swap.hasAnyDisclosureAction) await _loadOwnDisclosures();
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(isLoading: false, errorMessage: failure.message);
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(
        isLoading: false,
        errorMessage: 'تعذر تحميل التبادل. لم يتم افتراض أي حالة.',
      );
    }
  }

  Future<void> _refreshSilently() async {
    try {
      final swap = await repository.getSwap(swapId);
      if (!mounted) return;
      state = state.copyWith(swap: swap);
    } catch (_) {
      // The previous snapshot is kept; the caller already reports the conflict.
    }
  }

  Future<bool> _run(
    Future<void> Function() action, {
    required String successMessage,
    bool refresh = true,
  }) async {
    if (state.isBusy) return false;
    state = state.copyWith(
      isBusy: true,
      clearError: true,
      clearNotice: true,
    );
    try {
      await action();
      onListChanged();
      if (refresh) {
        try {
          final swap = await repository.getSwap(swapId);
          if (!mounted) return true;
          state = state.copyWith(
            swap: swap,
            isBusy: false,
            noticeMessage: successMessage,
          );
        } catch (_) {
          if (!mounted) return true;
          state = state.copyWith(
            isBusy: false,
            noticeMessage:
                '$successMessage تعذر تحديث العرض؛ أعد تحميل الصفحة للتأكد.',
          );
        }
      } else {
        if (!mounted) return true;
        state = state.copyWith(
          isBusy: false,
          noticeMessage: successMessage,
        );
      }
      return true;
    } on ConflictFailure catch (failure) {
      await _refreshSilently();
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

  Future<bool> acceptTerms() async {
    final swap = state.swap;
    final proposal = swap?.proposedTerms;
    if (swap == null || proposal == null) {
      state = state.copyWith(
        errorMessage: 'لا توجد شروط مقترحة صالحة لقبولها.',
      );
      return false;
    }
    return _run(
      () => repository.accept(
        swapId: swapId,
        termsVersion: proposal.version,
        expectedVersion: swap.version,
      ),
      successMessage: 'تم قبول الشروط المقترحة وأصبح التبادل ملزماً.',
    );
  }

  Future<bool> proposeTerms({
    required AssistanceKind assistanceKind,
    required DateTime? plannedStartAt,
    required DateTime? dueAt,
    required String conditions,
  }) async {
    final swap = state.swap;
    if (swap == null) return false;
    return _run(
      () => repository.proposeTerms(
        swapId: swapId,
        expectedVersion: swap.version,
        assistanceKind: assistanceKind,
        returnRequired: assistanceKind == AssistanceKind.loan,
        plannedStartAt: plannedStartAt,
        dueAt: dueAt,
        conditions: conditions,
      ),
      successMessage: 'تم إرسال الشروط كنسخة جديدة. لا تصبح ملزمة حتى يوافق الطرفان.',
    );
  }

  Future<bool> acknowledgeLatestTerms() async {
    final swap = state.swap;
    final proposal = swap?.proposedTerms;
    if (swap == null || proposal == null) {
      state = state.copyWith(errorMessage: 'لا توجد تعديلات بانتظار إقرارك.');
      return false;
    }
    return _run(
      () => repository.acknowledgeTerms(
        swapId: swapId,
        version: proposal.version,
        expectedVersion: swap.version,
      ),
      successMessage: 'تم تسجيل إقرارك على نسخة الشروط هذه.',
    );
  }

  Future<bool> confirmHandover() async {
    final swap = state.swap;
    final terms = swap?.terms;
    if (swap == null || terms == null) return false;
    return _run(
      () => repository.handover(
        swapId: swapId,
        termsVersion: terms.version,
        expectedVersion: swap.version,
      ),
      successMessage: _confirmedMessage(
        'التسليم',
        otherConfirmed:
            swap.confirmationState.handoverBy(swap.counterpartAlias ?? ''),
        completes: !swap.needsReturn,
      ),
    );
  }

  Future<bool> confirmFulfillment() async {
    final swap = state.swap;
    final terms = swap?.terms;
    if (swap == null || terms == null) return false;
    return _run(
      () => repository.fulfillment(
        swapId: swapId,
        termsVersion: terms.version,
        expectedVersion: swap.version,
      ),
      successMessage: _confirmedMessage(
        'الإرجاع',
        otherConfirmed:
            swap.confirmationState.fulfillmentBy(swap.counterpartAlias ?? ''),
        completes: true,
      ),
    );
  }

  /// What the viewer's confirmation led to, given what the other side did.
  static String _confirmedMessage(
    String step, {
    required bool otherConfirmed,
    required bool completes,
  }) {
    if (!otherConfirmed) return 'سُجّل تأكيد $step. بانتظار تأكيد الطرف الآخر.';
    return completes
        ? 'اكتمل التبادل. يمكنك الآن تقييم الطرف الآخر.'
        : 'اكتمل $step من الطرفين. يبقى التبادل مفتوحًا حتى تأكيد الإرجاع.';
  }

  Future<bool> withdraw() async {
    final swap = state.swap;
    if (swap == null) return false;
    return _run(
      () => repository.withdraw(swapId: swapId, expectedVersion: swap.version),
      successMessage: 'تم سحب طلبك من هذه الحاجة.',
    );
  }

  Future<bool> decline() async {
    final swap = state.swap;
    if (swap == null) return false;
    return _run(
      () => repository.decline(swapId: swapId, expectedVersion: swap.version),
      successMessage: 'تم رفض الطلب.',
    );
  }

  Future<bool> cancel() async {
    final swap = state.swap;
    if (swap == null) return false;
    return _run(
      () => repository.cancel(swapId: swapId, expectedVersion: swap.version),
      successMessage: 'تم إلغاء التبادل قبل أي إقرار تسليم.',
    );
  }

  Future<bool> reopenRequest() async {
    final postId = state.reopenPostId;
    if (postId == null) {
      state = state.copyWith(
        errorMessage:
            'تعذر تحديد الطلب الأصلي لهذا التبادل. أعد تحميل الصفحة ثم حاول مجدداً.',
      );
      return false;
    }
    return _run(
      () => repository.reopen(swapId: swapId, postId: postId),
      successMessage: 'تمت إعادة فتح الطلب الأصلي كطلب جديد قابل للطلبات.',
    );
  }

  /// Best effort: the server's view of what the viewer shares. On an older
  /// API (null) the session-local state is kept.
  Future<void> _loadOwnDisclosures() async {
    try {
      final own = await repository.getOwnDisclosures(swapId);
      if (!mounted || own == null) return;
      state = state.copyWith(ownDisclosures: own, ownDisclosuresKnown: true);
    } catch (_) {
      // The cards keep their last known state; actions still report errors.
    }
  }

  /// Arabic message for a failed share/revoke of [scope]. The server answers
  /// every consent refusal with one generic code, so the HTTP class decides.
  String _disclosureError(Object error, DisclosureScope scope, {
    required bool revoke,
  }) {
    final what = revoke
        ? 'تعذر سحب إذن ${scope.label}'
        : 'تعذرت مشاركة ${scope.label}';
    if (error is ConflictFailure) {
      return '$what: التبادل لم يعد في مرحلة تسمح بالمشاركة، أو تغيّرت بياناتك منذ إنشاء اللقطة. تم تحديث الصفحة؛ حاول مجدداً.';
    }
    if (error is NetworkFailure) {
      return '$what: لا يوجد اتصال بالخادم. لم يتغير شيء؛ حاول مجدداً.';
    }
    if (error is AuthFailure) {
      return '$what: ${error.message}';
    }
    if (error is Failure) return '$what. ${error.message}';
    return '$what. لم يتغير شيء؛ حاول مجدداً.';
  }

  Future<bool> _runDisclosure(
    DisclosureScope scope,
    Future<void> Function() action, {
    required bool revoke,
    required OwnDisclosures Function(OwnDisclosures current) onSuccess,
    required String successMessage,
  }) async {
    if (state.isBusy) return false;
    state = state.copyWith(
      isBusy: true,
      busyScope: scope,
      clearError: true,
      clearNotice: true,
    );
    try {
      await action();
      if (!mounted) return true;
      state = state.copyWith(
        isBusy: false,
        clearBusyScope: true,
        ownDisclosures: onSuccess(state.ownDisclosures),
        noticeMessage: successMessage,
      );
      await _loadOwnDisclosures();
      return true;
    } catch (error) {
      if (error is ConflictFailure) await _refreshSilently();
      if (error is ConflictFailure) await _loadOwnDisclosures();
      if (!mounted) return false;
      state = state.copyWith(
        isBusy: false,
        clearBusyScope: true,
        errorMessage: _disclosureError(error, scope, revoke: revoke),
      );
      return false;
    }
  }

  Future<bool> shareDisclosure(
    DisclosureScope scope, {
    String? meetingPoint,
  }) async {
    final point = meetingPoint?.trim();
    if (scope == DisclosureScope.meetingPoint &&
        (point == null || point.isEmpty)) {
      state = state.copyWith(
        clearNotice: true,
        errorMessage: 'أدخل نقطة لقاء محددة قبل المشاركة.',
      );
      return false;
    }
    return _runDisclosure(
      scope,
      () async {
        final snapshot = await repository.publishDisclosure(
          swapId: swapId,
          scope: scope,
          meetingPoint: scope == DisclosureScope.meetingPoint ? point : null,
        );
        await repository.grantConsent(
          swapId: swapId,
          scope: scope,
          snapshotId: snapshot.snapshotId,
        );
      },
      revoke: false,
      onSuccess: (current) => current.withScope(
        scope,
        scope == DisclosureScope.meetingPoint ? point : null,
      ),
      successMessage: 'تمت مشاركة ${scope.label} مع الطرف الآخر فقط ✓',
    );
  }

  Future<bool> revokeDisclosure(DisclosureScope scope) async {
    return _runDisclosure(
      scope,
      () => repository.revokeConsent(swapId: swapId, scope: scope),
      revoke: true,
      onSuccess: (current) => current.withoutScope(scope),
      successMessage:
          'تم سحب إذن ${scope.label}. لن يتمكن الطرف الآخر من عرضه بعد الآن.',
    );
  }

  /// Always fetches fresh: the counterpart may have shared or revoked since
  /// the last look, and nothing is cached locally.
  Future<void> loadCounterpartDisclosures() async {
    if (state.disclosuresLoading) return;
    state = state.copyWith(
      disclosuresLoading: true,
      clearError: true,
    );
    try {
      final disclosures = await repository.getCounterpartDisclosures(swapId);
      if (!mounted) return;
      state = state.copyWith(
        disclosuresLoading: false,
        counterpartDisclosures: disclosures,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        disclosuresLoading: false,
        clearDisclosures: true,
        errorMessage:
            'تعذر تحميل ما شاركه الطرف الآخر. ${failure.message}',
      );
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(
        disclosuresLoading: false,
        clearDisclosures: true,
        errorMessage: 'تعذر تحميل ما شاركه الطرف الآخر. لا توجد نسخة محفوظة محلياً.',
      );
    }
  }

  void hideCounterpartDisclosures() {
    state = state.copyWith(clearDisclosures: true);
  }

  Future<bool> submitRating({
    required int rating,
    String? comment,
  }) async {
    return _run(
      () => repository.rate(swapId: swapId, rating: rating, comment: comment),
      successMessage: 'تم إرسال التقييم بعد تحقق الخادم من اكتمال التبادل.',
    );
  }

  Future<DisputeCase?> openDispute() async {
    if (state.isBusy) return null;
    state = state.copyWith(
      isBusy: true,
      clearError: true,
      clearNotice: true,
    );
    try {
      final dispute = await repository.openDispute(swapId);
      onListChanged();
      if (!mounted) return dispute;
      state = state.copyWith(
        isBusy: false,
        noticeMessage: 'تم فتح النزاع وتجميد التبادل مؤقتاً على الخادم.',
      );
      try {
        final swap = await repository.getSwap(swapId);
        if (mounted) state = state.copyWith(swap: swap);
      } catch (_) {
        // The hold is already real; a stale snapshot is refreshed on reload.
      }
      return dispute;
    } on ConflictFailure catch (failure) {
      await _refreshSilently();
      if (mounted) {
        state = state.copyWith(isBusy: false, errorMessage: failure.message);
      }
      return null;
    } on Failure catch (failure) {
      if (mounted) {
        state = state.copyWith(isBusy: false, errorMessage: failure.message);
      }
      return null;
    } catch (_) {
      if (mounted) {
        state = state.copyWith(
          isBusy: false,
          errorMessage: 'تعذر فتح النزاع. لم يتم تأكيد إنشاء الحالة.',
        );
      }
      return null;
    }
  }

  void clearMessages() {
    state = state.copyWith(clearError: true, clearNotice: true);
  }
}
