import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/features/auth/domain/entities/auth_session.dart';
import 'package:haretna_mobile/features/notifications/domain/entities/notification_item.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';

import 'fake_repositories.dart';

/// Offline stand-in for the server's notion of "who is calling": the fake
/// repositories below answer for [activeUserId] only, like the real API
/// keyed by the bearer token, and reject calls with no session.
class FakeBackend {
  String? activeUserId;

  String requireUser() {
    final id = activeUserId;
    if (id == null) throw const AuthFailure('no session');
    return id;
  }
}

class UserScopedAuthRepository extends FakeAuthRepository {
  UserScopedAuthRepository(this.backend);

  final FakeBackend backend;

  @override
  Future<AuthSession> login({
    required String phone,
    required String password,
  }) async {
    final session = await super.login(phone: phone, password: password);
    backend.activeUserId = session.user.id;
    return session;
  }

  @override
  Future<void> logout() async {
    await super.logout();
    backend.activeUserId = null;
  }
}

class UserScopedPostsRepository extends FakePostsRepository {
  UserScopedPostsRepository(
    this.backend, {
    required this.feedByUser,
    required this.mineByUser,
  });

  final FakeBackend backend;
  final Map<String, List<Post>> feedByUser;
  final Map<String, List<Post>> mineByUser;

  @override
  Future<List<Post>> getPosts({
    required int offset,
    int limit = 20,
    String? category,
    String? search,
    String? originNeighborhoodId,
    FeedScope scope = FeedScope.all,
  }) async {
    final user = backend.requireUser();
    getPostsCalls.add((scope: scope, search: search, offset: offset));
    if (offset > 0) return const [];
    return scope == FeedScope.mine
        ? (mineByUser[user] ?? const [])
        : (feedByUser[user] ?? const []);
  }

  @override
  Future<Post> getPost(String id, {String? originNeighborhoodId}) async {
    final user = backend.requireUser();
    return [...?feedByUser[user], ...?mineByUser[user]]
        .firstWhere((post) => post.id == id);
  }
}

class UserScopedNotificationsRepository extends FakeNotificationsRepository {
  UserScopedNotificationsRepository(this.backend, {required this.byUser});

  final FakeBackend backend;
  final Map<String, List<NotificationItem>> byUser;

  @override
  Future<List<NotificationItem>> getNotifications() async {
    fetchCount++;
    return byUser[backend.requireUser()] ?? const [];
  }

  @override
  Future<NotificationItem?> markAsRead(String id) async {
    final user = backend.requireUser();
    final rows = byUser[user] ?? const <NotificationItem>[];
    byUser[user] = [
      for (final row in rows) row.id == id ? row.copyWith(isRead: true) : row,
    ];
    return byUser[user]!.firstWhere((row) => row.id == id);
  }
}

class UserScopedSwapsRepository extends FakeSwapsRepository {
  UserScopedSwapsRepository(this.backend, {required this.byUser});

  final FakeBackend backend;
  final Map<String, List<SwapSnapshot>> byUser;

  @override
  Future<MySwaps> getMySwaps() async => MySwaps(
        asRequester: byUser[backend.requireUser()] ?? const [],
        asHelper: const [],
      );
}
