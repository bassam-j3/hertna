import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/auth_session_manager.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/auth_repository_impl.dart';
import '../../../posts/domain/entities/neighborhood.dart';
import '../../domain/entities/user.dart';
import '../../domain/repositories/auth_repository.dart';
import 'auth_state.dart';

final authControllerProvider =
    StateNotifierProvider<AuthController, AuthState>((ref) {
  return AuthController(
    ref,
    ref.watch(authRepositoryProvider),
    ref.watch(authSessionManagerProvider),
  );
});

/// Neighborhoods for the sign-up form, read without a session.
final signupNeighborhoodsProvider =
    FutureProvider.autoDispose<List<Neighborhood>>(
  (ref) => ref.watch(authRepositoryProvider).getSignupNeighborhoods(),
);

class AuthController extends StateNotifier<AuthState> {
  final Ref _ref;
  final AuthRepository _repository;
  final AuthSessionManager _sessions;
  final ImagePicker _picker = ImagePicker();
  StreamSubscription<SessionExpiredEvent>? _sessionEvents;
  bool _checking = false;

  AuthController(this._ref, this._repository, this._sessions)
      : super(const AuthState()) {
    _sessionEvents = _sessions.events.listen((_) => _handleExpired());
  }

  Future<void> checkSession() async {
    if (_checking) return;
    _checking = true;
    state = state.copyWith(status: AuthStatus.initializing, errorMessage: null);
    try {
      final hasSession = await _sessions.hasSession();
      if (!hasSession) {
        state = const AuthState(status: AuthStatus.unauthenticated);
        return;
      }
      final user = await _repository.getCurrentUser();
      state = AuthState(status: AuthStatus.authenticated, user: user);
      _bumpEpoch();
    } on AuthFailure catch (failure) {
      await _repository.clearLocalSession();
      state = AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage: failure.message,
      );
    } on NetworkFailure catch (failure) {
      final cached = await _repository.readCachedUser();
      if (cached != null) {
        state = AuthState(
          status: AuthStatus.offlineAuthenticated,
          user: cached,
          noticeMessage:
              'أنت في وضع غير متصل. البيانات المعروضة محفوظة على هذا الجهاز، ولا يمكن تنفيذ إجراءات محمية.',
        );
      } else {
        state = AuthState(
          status: AuthStatus.unauthenticated,
          errorMessage: failure.message,
        );
      }
    } on Failure catch (failure) {
      state = AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage: failure.message,
      );
    } catch (_) {
      state = const AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage: 'تعذر التحقق من الجلسة. يرجى المحاولة مجدداً.',
      );
    } finally {
      _checking = false;
    }
  }

  Future<bool> login({
    required String phone,
    required String password,
  }) async {
    if (state.isSubmitting) return false;
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      final session = await _repository.login(phone: phone, password: password);
      state = AuthState(
        status: AuthStatus.authenticated,
        user: session.user,
        noticeMessage: 'تم تسجيل الدخول بجلسة آمنة.',
      );
      _bumpEpoch();
      return true;
    } on Failure catch (failure) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        user: null,
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    } catch (_) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        user: null,
        isSubmitting: false,
        errorMessage: 'تعذر تسجيل الدخول. لم يتم تأكيد نجاح العملية.',
      );
      return false;
    }
  }

  Future<bool> activate({
    required String setupToken,
    required String password,
    String? name,
    String? phone,
  }) async {
    if (state.isSubmitting) return false;
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      final session = await _repository.activate(
        setupToken: setupToken,
        password: password,
        name: name,
        phone: phone,
      );
      state = AuthState(
        status: AuthStatus.authenticated,
        user: session.user,
        noticeMessage: 'تم تفعيل الحساب بجلسة آمنة.',
      );
      _bumpEpoch();
      return true;
    } on Failure catch (failure) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    } finally {
      if (mounted && state.isSubmitting) {
        state = state.copyWith(isSubmitting: false);
      }
    }
  }

  Future<bool> signup({
    required String name,
    required String phone,
    required String neighborhoodId,
    required String password,
  }) async {
    if (state.isSubmitting) return false;
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      final session = await _repository.signup(
        name: name,
        phone: phone,
        neighborhoodId: neighborhoodId,
        password: password,
      );
      state = AuthState(
        status: AuthStatus.authenticated,
        user: session.user,
        noticeMessage: 'تم إنشاء حسابك وأُرسل طلب التوثيق إلى لجنة الحي.',
      );
      _bumpEpoch();
      return true;
    } on Failure catch (failure) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    } finally {
      if (mounted && state.isSubmitting) {
        state = state.copyWith(isSubmitting: false);
      }
    }
  }

  /// Files a review request for the signed-in account and reports its
  /// reference, which the review dashboard shows too.
  Future<bool> requestOwnRecovery({
    required String mode,
    String? newPhone,
  }) async {
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      final receipt = await _repository.requestOwnRecovery(
        mode: mode,
        newPhone: newPhone,
      );
      state = state.copyWith(
        isSubmitting: false,
        noticeMessage: receipt.alreadyOpen
            ? 'لديك طلب من هذا النوع قيد المراجعة بالمرجع ${receipt.reference}، ولم يُنشأ طلب جديد. لتعديل بياناته راجع لجنة حيك.'
            : 'تم تسجيل طلبك بالمرجع ${receipt.reference}، وهو الآن في قائمة المراجعة. الخطوة التالية: راجع لجنة حيك واذكر المرجع لتستلم رمز الإعداد. لن تصلك رسالة SMS.',
      );
      return true;
    } on Failure catch (failure) {
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    }
  }

  Future<bool> requestRecovery({
    required String phone,
    required String mode,
    String? newPhone,
  }) async {
    if (state.isSubmitting) return false;
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      await _repository.requestRecovery(
        phone: phone,
        mode: mode,
        newPhone: newPhone,
      );
      state = state.copyWith(
        isSubmitting: false,
        noticeMessage:
            'تم إرسال الطلب. إن كان الرقم مسجّلاً، فطلبك الآن في قائمة المراجعة. الخطوة التالية: راجع لجنة حيك ومعك ما يثبت هويتك لتستلم رمز الإعداد. لن تصلك رسالة SMS.',
      );
      return true;
    } on Failure catch (failure) {
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    }
  }

  Future<bool> completeSetup({
    required String setupToken,
    required String password,
  }) async {
    if (state.isSubmitting) return false;
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      await _repository.completeSetup(
        setupToken: setupToken,
        password: password,
      );
      state = state.copyWith(
        isSubmitting: false,
        noticeMessage:
            'تم تعيين كلمة المرور. سجّل الدخول بالهاتف وكلمة المرور الجديدة.',
      );
      return true;
    } on Failure catch (failure) {
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    }
  }

  Future<bool> completePhoneChange({
    required String setupToken,
    required String password,
  }) async {
    if (state.isSubmitting) return false;
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      await _repository.completePhoneChange(
        setupToken: setupToken,
        password: password,
      );
      state = state.copyWith(
        isSubmitting: false,
        noticeMessage:
            'تم إكمال تغيير الهاتف عبر المسار المشرف. سجّل الدخول بالرقم الجديد.',
      );
      return true;
    } on Failure catch (failure) {
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    }
  }

  /// A completed password reset or phone change bumps the account's auth
  /// version on the server, which ends every existing session. A signed-in
  /// user who completed it from Profile is signed out locally right away
  /// (keeping [notice]) instead of failing on their next request.
  Future<void> endSessionAfterCredentialChange(String notice) async {
    if (!state.isAuthenticated) return;
    await _repository.logout();
    if (!mounted) return;
    state = AuthState(
      status: AuthStatus.unauthenticated,
      noticeMessage: notice,
    );
    _bumpEpoch();
  }

  Future<void> logout() async {
    if (state.isSubmitting) return;
    state = state.copyWith(isSubmitting: true, errorMessage: null);
    await _repository.logout();
    if (!mounted) return;
    state = const AuthState(
      status: AuthStatus.unauthenticated,
      noticeMessage: 'تم تسجيل الخروج ومسح بيانات الجلسة من هذا الجهاز.',
    );
    _bumpEpoch();
  }

  Future<bool> logoutAll() async {
    if (state.isSubmitting) return false;
    state = state.copyWith(
      isSubmitting: true,
      errorMessage: null,
      noticeMessage: null,
    );
    try {
      final count = await _repository.logoutAll();
      if (!mounted) return false;
      state = AuthState(
        status: AuthStatus.unauthenticated,
        noticeMessage:
            'تم تسجيل الخروج من هذا الجهاز وإلغاء $count من مجموعات الجلسات.',
      );
      _bumpEpoch();
      return true;
    } on Failure catch (failure) {
      if (!mounted) return false;
      state = AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage:
            'تم مسح جلسة هذا الجهاز، لكن تعذر تأكيد إلغاء الجلسات الأخرى: ${failure.message}',
      );
      _bumpEpoch();
      return false;
    }
  }

  Future<void> loadSessions() async {
    state = state.copyWith(sessionsLoading: true, sessionsError: null);
    try {
      final sessions = await _repository.getSessions();
      if (!mounted) return;
      state = state.copyWith(
        sessions: sessions,
        sessionsLoading: false,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        sessionsLoading: false,
        sessionsError: failure.message,
      );
    }
  }

  Future<void> refreshUser() async {
    if (!state.isAuthenticated || state.isOffline) return;
    try {
      final user = await _repository.getCurrentUser();
      if (!mounted) return;
      state = state.copyWith(status: AuthStatus.authenticated, user: user);
    } catch (_) {
      // Keep the last locally confirmed identity; no fake success is shown.
    }
  }

  Future<bool> updateProfile({
    String? name,
    String? city,
    String? neighborhood,
    String? bio,
  }) async {
    if (state.isOffline || state.isSubmitting) return false;
    state = state.copyWith(isSubmitting: true, errorMessage: null, noticeMessage: null);
    try {
      final user = await _repository.updateProfile(
        name: name,
        city: city,
        neighborhood: neighborhood,
        bio: bio,
      );
      if (!mounted) return false;
      state = state.copyWith(
        user: user,
        isSubmitting: false,
        noticeMessage: 'تم تحديث الملف الشخصي.',
      );
      return true;
    } on Failure catch (failure) {
      if (!mounted) return false;
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    }
  }

  Future<bool> pickAndUploadAvatar(ImageSource source) async {
    if (state.isOffline || state.isSubmitting) return false;
    try {
      final picked = await _picker.pickImage(
        source: source,
        maxWidth: 800,
        maxHeight: 800,
        imageQuality: 85,
      );
      if (picked == null) return false;
      if (!mounted) return false;
      state = state.copyWith(isSubmitting: true, errorMessage: null);
      final user = await _repository.uploadAvatar(picked.path);
      if (!mounted) return false;
      state = state.copyWith(
        user: user,
        isSubmitting: false,
        noticeMessage: 'تم تحديث الصورة الشخصية.',
      );
      return true;
    } on Failure catch (failure) {
      if (!mounted) return false;
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: failure.message,
      );
      return false;
    } catch (_) {
      if (!mounted) return false;
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: 'تعذر اختيار الصورة أو رفعها.',
      );
      return false;
    }
  }

  void clearMessages() {
    state = state.copyWith(errorMessage: null, noticeMessage: null);
  }

  void clearError() {
    state = state.copyWith(errorMessage: null);
  }

  Future<void> _handleExpired() async {
    await _repository.clearLocalSession();
    if (!mounted) return;
    state = const AuthState(
      status: AuthStatus.unauthenticated,
      errorMessage: 'انتهت الجلسة أو تم إلغاؤها. يرجى تسجيل الدخول مجدداً.',
    );
    _bumpEpoch();
  }

  void _bumpEpoch() {
    if (!mounted) return;
    final notifier = _ref.read(sessionEpochProvider.notifier);
    notifier.state = notifier.state + 1;
  }

  User? get currentUser => state.user;

  @override
  void dispose() {
    _sessionEvents?.cancel();
    super.dispose();
  }
}
