import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

/// Offline Dio adapter: answers every request from [handler] with a JSON body
/// and records the request, so tests can assert exactly what the app sends
/// and feed it backend-shaped payloads.
class JsonAdapter implements HttpClientAdapter {
  JsonAdapter(this.handler);

  final ({int status, Object? body}) Function(RequestOptions options) handler;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    // Read the body like a real adapter, so uploaded files are closed.
    await requestStream?.drain<void>();
    requests.add(options);
    final result = handler(options);
    return ResponseBody.fromString(
      jsonEncode(result.body),
      result.status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Dio jsonDio(JsonAdapter adapter) {
  final dio = Dio(BaseOptions(baseUrl: 'https://api.test/api'));
  dio.httpClientAdapter = adapter;
  return dio;
}

/// One `GET /posts` row exactly as `serializeBrowsePost` emits it.
Map<String, dynamic> backendPost({
  required String id,
  required String title,
  required String category,
  String neighborhoodId = 'n1',
  String neighborhoodName = 'الميدان',
  String distanceBand = 'SAME_NEIGHBORHOOD',
  bool urgent = false,
  String description = '',
}) {
  return {
    'id': id,
    'title': title,
    'description': description,
    'category': category,
    'type': 'REQUEST',
    'urgent': urgent,
    'location': '',
    'image': null,
    'isAnonymous': false,
    'tags': <String>[],
    'createdAt': '2026-12-01T10:00:00.000Z',
    'updatedAt': '2026-12-01T10:00:00.000Z',
    'user': {
      'id': 'owner-$id',
      'name': 'جار $id',
      'avatar': null,
      'neighborhood': neighborhoodName,
    },
    'neighborhood': {
      'id': neighborhoodId,
      'city': 'مدينة الاختبار',
      'name': neighborhoodName,
      'slug': 'slug-$neighborhoodId',
    },
    'distanceBand': distanceBand,
  };
}

/// Anonymous `GET /posts` row: controlled codes only, no `user`.
Map<String, dynamic> backendAnonymousPost({
  required String id,
  required String categoryCode,
  String neighborhoodId = 'n1',
  String distanceBand = 'SAME_NEIGHBORHOOD',
}) {
  return {
    'id': id,
    'title': 'طلب مساعدة',
    'description': '',
    'category': categoryCode,
    'type': 'REQUEST',
    'urgent': false,
    'location': '',
    'image': null,
    'isAnonymous': true,
    'tags': <String>[],
    'createdAt': '2026-12-01T10:00:00.000Z',
    'updatedAt': '2026-12-01T10:00:00.000Z',
    'anonymousCategoryCode': categoryCode,
    'anonymousNeedCode': 'ITEM',
    'anonymousQuantity': 2,
    'neighborhood': {
      'id': neighborhoodId,
      'city': 'مدينة الاختبار',
      'name': 'الميدان',
      'slug': 'slug-$neighborhoodId',
    },
    'distanceBand': distanceBand,
  };
}
