import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

final secureStorageServiceProvider = Provider<SecureStorageService>((ref) {
  return SecureStorageService(
    const FlutterSecureStorage(
      aOptions: AndroidOptions(encryptedSharedPreferences: true),
    ),
  );
});

/// Small indirection so tests never touch platform secure storage.
abstract class SecureKeyValueStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class FlutterSecureKeyValueStore implements SecureKeyValueStore {
  final FlutterSecureStorage _storage;

  const FlutterSecureKeyValueStore(this._storage);

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

class StoredSession {
  final String accessToken;
  final String refreshToken;
  final String sessionId;

  const StoredSession({
    required this.accessToken,
    required this.refreshToken,
    required this.sessionId,
  });
}

/// Bearer access/refresh credentials and the cached owner profile live only in
/// platform secure storage. No token or user-scoped value is written to plain
/// preferences, logs or an offline disclosure cache.
class SecureStorageService {
  final SecureKeyValueStore _store;

  static const String _keyAccessToken = 'auth_access_token';
  static const String _keyRefreshToken = 'auth_refresh_token';
  static const String _keySessionId = 'auth_session_id';
  static const String _keyUser = 'auth_user';

  /// Legacy (W11) swapId->postId reopen map. The requester's exchange snapshot
  /// now carries `postId`, so this key is never written; it is only deleted.
  static const String legacyKeySwapPostMap = 'session_swap_post_map';

  SecureStorageService(FlutterSecureStorage storage)
      : _store = FlutterSecureKeyValueStore(storage);

  SecureStorageService.withStore(this._store);

  Future<void> saveSession(StoredSession session) async {
    await _store.write(_keyAccessToken, session.accessToken);
    await _store.write(_keyRefreshToken, session.refreshToken);
    await _store.write(_keySessionId, session.sessionId);
  }

  Future<StoredSession?> readSession() async {
    final accessToken = await _store.read(_keyAccessToken);
    final refreshToken = await _store.read(_keyRefreshToken);
    final sessionId = await _store.read(_keySessionId);
    if (accessToken == null ||
        accessToken.isEmpty ||
        refreshToken == null ||
        refreshToken.isEmpty ||
        sessionId == null ||
        sessionId.isEmpty) {
      return null;
    }
    return StoredSession(
      accessToken: accessToken,
      refreshToken: refreshToken,
      sessionId: sessionId,
    );
  }

  Future<String?> get accessToken => _store.read(_keyAccessToken);

  Future<String?> get refreshToken => _store.read(_keyRefreshToken);

  Future<void> saveUserRaw(String jsonUser) =>
      _store.write(_keyUser, jsonUser);

  Future<String?> getUserRaw() => _store.read(_keyUser);

  /// Deletes values written by older app versions that are no longer used.
  /// Safe to call on every start: it only deletes when the key is present.
  Future<void> purgeLegacyKeys() async {
    if (await _store.read(legacyKeySwapPostMap) != null) {
      await _store.delete(legacyKeySwapPostMap);
    }
  }

  /// Removes credentials and every user-scoped cached value. Callers must also
  /// clear in-memory providers after awaiting this method.
  Future<void> clearSession() async {
    await Future.wait([
      _store.delete(_keyAccessToken),
      _store.delete(_keyRefreshToken),
      _store.delete(_keySessionId),
      _store.delete(_keyUser),
      _store.delete(legacyKeySwapPostMap),
    ]);
  }
}
