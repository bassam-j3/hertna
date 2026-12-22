import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Non-secret UI preferences (theme mode, …).
///
/// Backed by the platform key-value store the app already ships
/// (flutter_secure_storage), so no extra native plugin is needed. Keys here
/// are device preferences, not user data: they are deliberately NOT removed
/// by `SecureStorageService.clearSession()`. Never put tokens or user-scoped
/// values here. Abstracted so tests use an in-memory store.
abstract class PreferencesStore {
  Future<String?> getString(String key);
  Future<void> setString(String key, String value);
}

class DevicePreferencesStore implements PreferencesStore {
  final FlutterSecureStorage _storage;

  const DevicePreferencesStore(this._storage);

  static const String _prefix = 'pref_';

  @override
  Future<String?> getString(String key) => _storage.read(key: '$_prefix$key');

  @override
  Future<void> setString(String key, String value) =>
      _storage.write(key: '$_prefix$key', value: value);
}

final preferencesStoreProvider = Provider<PreferencesStore>(
  (ref) => const DevicePreferencesStore(
    FlutterSecureStorage(
      aOptions: AndroidOptions(encryptedSharedPreferences: true),
    ),
  ),
);
