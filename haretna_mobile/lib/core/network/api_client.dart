import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../constants/api_endpoints.dart';
import '../session/auth_session_manager.dart';
import '../storage/secure_storage_service.dart';
import 'auth_interceptor.dart';

final apiClientProvider = Provider<Dio>((ref) {
  final storage = ref.watch(secureStorageServiceProvider);
  final sessions = ref.watch(authSessionManagerProvider);

  final dio = Dio(
    BaseOptions(
      baseUrl: ApiEndpoints.baseUrl,
      connectTimeout: ApiEndpoints.connectTimeout,
      receiveTimeout: ApiEndpoints.receiveTimeout,
      headers: const {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'X-Client-Class': 'mobile',
      },
    ),
  );

  dio.interceptors.add(AuthInterceptor(storage, sessions, dio));
  if (kDebugMode) {
    dio.interceptors.add(_MetadataOnlyLogInterceptor());
  }
  return dio;
});

/// Debug logging intentionally contains no headers or bodies: bearer tokens,
/// passwords, refresh credentials and disclosure snapshots never reach logs.
class _MetadataOnlyLogInterceptor extends Interceptor {
  @override
  void onResponse(Response<dynamic> response, ResponseInterceptorHandler handler) {
    debugPrint(
      '[api] ${response.requestOptions.method} '
      '${response.requestOptions.uri.path} -> ${response.statusCode}',
    );
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    debugPrint(
      '[api] ${err.requestOptions.method} '
      '${err.requestOptions.uri.path} -> ${err.response?.statusCode ?? err.type.name}',
    );
    handler.next(err);
  }
}
