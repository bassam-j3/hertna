import 'user.dart';

class AuthSession {
  final String accessToken;
  final String refreshToken;
  final String sessionId;
  final User user;

  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.sessionId,
    required this.user,
  });
}

class SessionInfo {
  final String id;
  final String transport;
  final String clientClass;
  final DateTime? authenticatedAt;
  final DateTime? absoluteExpiresAt;
  final DateTime? lastSeenAt;
  final DateTime? revokedAt;
  final String? revocationReason;
  final bool active;
  final bool current;

  const SessionInfo({
    required this.id,
    required this.transport,
    required this.clientClass,
    this.authenticatedAt,
    this.absoluteExpiresAt,
    this.lastSeenAt,
    this.revokedAt,
    this.revocationReason,
    required this.active,
    required this.current,
  });
}
