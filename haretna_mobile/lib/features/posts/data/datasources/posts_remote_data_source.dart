import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/network/api_client.dart';
import '../../../../core/network/photo_part.dart';
import '../../domain/entities/post.dart';
import '../models/post_model.dart';

final postsRemoteDataSourceProvider = Provider<PostsRemoteDataSource>((ref) {
  return PostsRemoteDataSource(ref.watch(apiClientProvider));
});

class PostsRemoteDataSource {
  final Dio _dio;

  PostsRemoteDataSource(this._dio);

  Future<List<PostModel>> fetchPosts({
    required int offset,
    required int limit,
    String? category,
    String? search,
    String? originNeighborhoodId,
    FeedScope scope = FeedScope.all,
  }) async {
    final response = await _dio.get<List<dynamic>>(
      ApiEndpoints.posts,
      queryParameters: {
        'type': 'REQUEST',
        'limit': limit.clamp(1, 50),
        'offset': offset,
        if (category != null && category.isNotEmpty) 'category': category,
        if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
        if (originNeighborhoodId != null && originNeighborhoodId.isNotEmpty)
          'originNeighborhoodId': originNeighborhoodId,
        if (scope == FeedScope.mine) 'scope': 'mine',
      },
    );
    final rows = response.data ?? const [];
    return rows
        .whereType<Map<String, dynamic>>()
        .map(PostModel.fromJson)
        .where((post) => post.id.isNotEmpty)
        .toList(growable: false);
  }

  Future<PostModel> fetchPost(
    String id, {
    String? originNeighborhoodId,
  }) async {
    final response = await _dio.get<Map<String, dynamic>>(
      ApiEndpoints.postDetail(id),
      queryParameters: {
        if (originNeighborhoodId != null && originNeighborhoodId.isNotEmpty)
          'originNeighborhoodId': originNeighborhoodId,
      },
    );
    final data = response.data;
    if (data == null) throw StateError('EMPTY_POST');
    return PostModel.fromJson(data);
  }

  Future<PostModel> createPost(Map<String, dynamic> payload) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.posts,
      data: payload,
    );
    final data = response.data;
    if (data == null) throw StateError('EMPTY_POST');
    return PostModel.fromJson(data);
  }

  /// Uploads an ordinary request's photo as a PUBLIC `REQUEST_IMAGE` object
  /// and returns its server media path (e.g. `/api/media/<id>`), which is
  /// sent as the post's `image`. Never used for anonymous requests.
  Future<String> uploadRequestImage({
    required String filePath,
    required String fileName,
  }) async {
    final form = FormData.fromMap({
      'visibility': 'PUBLIC',
      'purpose': 'REQUEST_IMAGE',
      'file': await photoPart(filePath),
    });
    final response = await _dio.post<Map<String, dynamic>>(
      '/uploads',
      data: form,
    );
    final url = response.data?['url'];
    if (url is! String || url.isEmpty) throw StateError('EMPTY_UPLOAD');
    return url;
  }

  Future<void> reopenPost(String postId, String cancelledSwapId) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.postReopen(postId),
      data: {'cancelledSwapId': cancelledSwapId},
    );
  }

  Future<List<NeighborhoodModel>> fetchNeighborhoods() async {
    final response = await _dio.get<List<dynamic>>(ApiEndpoints.neighborhoods);
    final rows = response.data ?? const [];
    return rows
        .whereType<Map<String, dynamic>>()
        .map(NeighborhoodModel.fromJson)
        .where((neighborhood) => neighborhood.id.isNotEmpty)
        .toList(growable: false);
  }
}
