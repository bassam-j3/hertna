import 'package:dio/dio.dart';

import '../constants/api_endpoints.dart';
import '../session/auth_session_manager.dart';
import '../storage/secure_storage_service.dart';

/// Attaches the mobile bearer token and performs one shared refresh after a
/// 401. Login/register/refresh never trigger a refresh loop.
class AuthInterceptor extends Interceptor {
  final SecureStorageService _storage;
  final AuthSessionManager _sessions;
  final Dio _dio;

  AuthInterceptor(this._storage, this._sessions, this._dio);

  bool _isAuthEntryPoint(String path) {
    return path.endsWith(ApiEndpoints.login) ||
        path.endsWith(ApiEndpoints.register) ||
        path.endsWith(ApiEndpoints.refresh) ||
        path.endsWith(ApiEndpoints.recoveryRequest) ||
        path.endsWith(ApiEndpoints.credentialsSetup) ||
        path.endsWith(ApiEndpoints.phoneChangeComplete);
  }

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    options.headers['X-Client-Class'] = 'mobile';
    options.headers['Accept'] = 'application/json';
    if (!_isAuthEntryPoint(options.path)) {
      final token = await _storage.accessToken;
      if (token != null && token.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer $token';
      }
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final status = err.response?.statusCode;
    final options = err.requestOptions;
    final alreadyRetried = options.extra['authRetried'] == true;
    if (status != 401 ||
        alreadyRetried ||
        _isAuthEntryPoint(options.path) ||
        options.path.endsWith(ApiEndpoints.logout)) {
      handler.next(err);
      return;
    }

    try {
      final rotated = await _sessions.refreshAccessToken();
      if (rotated == null) {
        handler.next(err);
        return;
      }
      final retryOptions = options.copyWith(
        headers: {
          ...options.headers,
          'Authorization': 'Bearer ${rotated.accessToken}',
        },
      );
      retryOptions.extra['authRetried'] = true;
      final response = await _dio.fetch<dynamic>(retryOptions);
      handler.resolve(response);
    } on DioException catch (refreshError) {
      err.requestOptions.extra['networkDuringRefresh'] = true;
      err.requestOptions.extra['refreshError'] = refreshError;
      handler.next(err);
    } catch (_) {
      handler.next(err);
    }
  }
}
