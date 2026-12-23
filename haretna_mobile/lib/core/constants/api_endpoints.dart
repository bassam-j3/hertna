import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb, kReleaseMode;

/// Raised when the API base URL is not safe to use for this build.
class ApiUrlConfigurationError extends Error {
  final String message;

  ApiUrlConfigurationError(this.message);

  @override
  String toString() => 'ApiUrlConfigurationError: $message';
}

/// Pure rule for choosing the backend base URL.
///
/// * Release builds must be given `--dart-define=API_URL=https://...`. A
///   missing, non-HTTPS or host-less value throws [ApiUrlConfigurationError]
///   so a release APK can never silently talk to localhost or cleartext HTTP.
/// * Debug/profile/test builds use [configured] when set, otherwise
///   [developmentFallback] (emulator/simulator loopback).
String resolveApiBaseUrl({
  required String configured,
  required bool isRelease,
  required String developmentFallback,
}) {
  final value = configured.trim();
  if (!isRelease) {
    return value.isNotEmpty ? value : developmentFallback;
  }
  if (value.isEmpty) {
    throw ApiUrlConfigurationError(
      'API_URL is not set. Release builds require '
      '--dart-define=API_URL=https://<host>/api.',
    );
  }
  final uri = Uri.tryParse(value);
  if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) {
    throw ApiUrlConfigurationError(
      'API_URL must be an absolute https:// URL in release builds.',
    );
  }
  return value;
}

/// Backend `/api` routes used by the regular-user mobile client.
///
/// The mobile app never calls admin, moderation or initiative-curation
/// routes; residents only read, join and leave initiatives.
class ApiEndpoints {
  ApiEndpoints._();

  static const String _configuredUrl = String.fromEnvironment('API_URL');

  /// Base URL from `--dart-define=API_URL=https://.../api`. Only debug,
  /// profile and test builds fall back to the Android emulator (10.0.2.2) or
  /// localhost; release builds fail closed (see [resolveApiBaseUrl]).
  static String get baseUrl => resolveApiBaseUrl(
        configured: _configuredUrl,
        isRelease: kReleaseMode,
        developmentFallback: _developmentFallback(),
      );

  /// Startup check: `null` when the configured URL is usable for this build,
  /// otherwise a human-readable reason. `main()` refuses to start the app
  /// when this is non-null.
  static String? get configurationError {
    try {
      baseUrl;
      return null;
    } on ApiUrlConfigurationError catch (error) {
      return error.message;
    }
  }

  static String _developmentFallback() {
    if (kIsWeb) {
      return 'http://localhost:3000/api';
    }
    try {
      if (Platform.isAndroid) {
        return 'http://10.0.2.2:3000/api';
      }
    } catch (_) {
      // Fallback for non-standard environments.
    }
    return 'http://localhost:3000/api';
  }

  // Auth
  static const String login = '/auth/login';
  static const String register = '/auth/register';
  static const String signup = '/auth/signup';
  static const String signupNeighborhoods = '/auth/signup/neighborhoods';
  static const String refresh = '/auth/refresh';
  static const String logout = '/auth/logout';
  static const String logoutAll = '/auth/logout-all';
  static const String me = '/auth/me';
  static const String sessions = '/auth/sessions';
  static const String recoveryRequest = '/auth/recovery/request';
  static const String ownRecoveryRequest = '/auth/recovery/request/mine';
  static const String credentialsSetup = '/auth/credentials/setup';
  static const String phoneChangeComplete = '/auth/phone-change/complete';

  // Profile
  static const String updateProfile = '/users/me';
  static const String updateAvatar = '/users/me/avatar';

  // Browse
  static const String neighborhoods = '/neighborhoods';
  static const String posts = '/posts';
  static String postDetail(String id) => '/posts/$id';
  static String postReopen(String id) => '/posts/$id/reopen';

  // Initiatives
  static const String initiatives = '/initiatives';
  static String initiative(String id) => '/initiatives/$id';
  static String initiativeMembership(String id) =>
      '/initiatives/$id/membership';
  static String initiativeVenue(String id) => '/initiatives/$id/venue';

  // Exchanges
  static const String swaps = '/swaps';
  static const String mySwaps = '/swaps/my-swaps';
  static String swapDetail(String id) => '/swaps/$id';
  static String swapTerms(String id) => '/swaps/$id/terms';
  static String swapAccept(String id) => '/swaps/$id/accept';
  static String swapAcknowledgment(String id, int version) =>
      '/swaps/$id/terms/$version/acknowledgments';
  static String swapHandover(String id) => '/swaps/$id/handover';
  static String swapFulfillment(String id) => '/swaps/$id/fulfillment';
  static String swapWithdraw(String id) => '/swaps/$id/withdraw';
  static String swapDecline(String id) => '/swaps/$id/decline';
  static String swapCancel(String id) => '/swaps/$id/cancel';
  static String swapDisclosure(String id, String scope) =>
      '/swaps/$id/disclosures/$scope';
  static String swapConsent(String id, String scope) =>
      '/swaps/$id/consents/$scope';
  static String swapCounterpartDisclosures(String id) =>
      '/swaps/$id/counterpart-disclosures';
  static String swapMyDisclosures(String id) => '/swaps/$id/my-disclosures';

  // Ratings and participant disputes
  static const String ratings = '/ratings';
  static String swapDisputes(String id) => '/swaps/$id/disputes';
  static String disputeDetail(String id) => '/disputes/$id';
  static String disputeSubmissions(String id) => '/disputes/$id/submissions';
  static String disputeEvidence(String id) => '/disputes/$id/evidence';
  static String disputeAppeal(String id) => '/disputes/$id/appeal';

  // Notifications
  static const String notifications = '/notifications';
  static const String readAllNotifications = '/notifications/read-all';
  static const String clearAllNotifications = '/notifications/all';
  static String readNotification(String id) => '/notifications/$id/read';
  static String deleteNotification(String id) => '/notifications/$id';

  static const Duration connectTimeout = Duration(seconds: 15);
  static const Duration receiveTimeout = Duration(seconds: 20);
}
