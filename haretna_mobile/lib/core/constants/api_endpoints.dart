import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;

/// Backend `/api` routes used by the regular-user mobile client.
///
/// The mobile app never calls admin, moderation or initiative routes.
class ApiEndpoints {
  ApiEndpoints._();

  /// Dynamic base URL for the Android emulator (10.0.2.2), iOS simulator
  /// (localhost), web (localhost) or a physical device via
  /// `--dart-define=API_URL=https://.../api`.
  static String get baseUrl {
    const customUrl = String.fromEnvironment('API_URL');
    if (customUrl.isNotEmpty) {
      return customUrl;
    }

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
  static const String refresh = '/auth/refresh';
  static const String logout = '/auth/logout';
  static const String logoutAll = '/auth/logout-all';
  static const String me = '/auth/me';
  static const String sessions = '/auth/sessions';
  static const String recoveryRequest = '/auth/recovery/request';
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
