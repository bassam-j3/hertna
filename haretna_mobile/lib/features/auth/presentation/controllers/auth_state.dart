import '../../domain/entities/auth_session.dart';
import '../../domain/entities/user.dart';

enum AuthStatus {
  initializing,
  authenticated,
  offlineAuthenticated,
  unauthenticated,
}

const Object _unset = Object();

class AuthState {
  final AuthStatus status;
  final User? user;
  final String? errorMessage;
  final String? noticeMessage;
  final bool isSubmitting;
  final List<SessionInfo> sessions;
  final bool sessionsLoading;
  final String? sessionsError;

  const AuthState({
    this.status = AuthStatus.initializing,
    this.user,
    this.errorMessage,
    this.noticeMessage,
    this.isSubmitting = false,
    this.sessions = const [],
    this.sessionsLoading = false,
    this.sessionsError,
  });

  bool get isAuthenticated =>
      status == AuthStatus.authenticated ||
      status == AuthStatus.offlineAuthenticated;

  bool get isOffline => status == AuthStatus.offlineAuthenticated;

  bool get isInitializing => status == AuthStatus.initializing;

  AuthState copyWith({
    AuthStatus? status,
    Object? user = _unset,
    Object? errorMessage = _unset,
    Object? noticeMessage = _unset,
    bool? isSubmitting,
    List<SessionInfo>? sessions,
    bool? sessionsLoading,
    Object? sessionsError = _unset,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: identical(user, _unset) ? this.user : user as User?,
      errorMessage: identical(errorMessage, _unset)
          ? this.errorMessage
          : errorMessage as String?,
      noticeMessage: identical(noticeMessage, _unset)
          ? this.noticeMessage
          : noticeMessage as String?,
      isSubmitting: isSubmitting ?? this.isSubmitting,
      sessions: sessions ?? this.sessions,
      sessionsLoading: sessionsLoading ?? this.sessionsLoading,
      sessionsError: identical(sessionsError, _unset)
          ? this.sessionsError
          : sessionsError as String?,
    );
  }
}
