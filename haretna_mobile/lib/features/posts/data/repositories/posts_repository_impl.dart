import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/network/api_failure.dart';
import '../../domain/entities/neighborhood.dart';
import '../../domain/entities/post.dart';
import '../../domain/repositories/posts_repository.dart';
import '../datasources/posts_remote_data_source.dart';

final postsRepositoryProvider = Provider<PostsRepository>((ref) {
  return PostsRepositoryImpl(ref.watch(postsRemoteDataSourceProvider));
});

class PostsRepositoryImpl implements PostsRepository {
  final PostsRemoteDataSource _remote;

  PostsRepositoryImpl(this._remote);

  @override
  Future<List<Post>> getPosts({
    required int offset,
    int limit = 20,
    String? category,
    String? search,
    String? originNeighborhoodId,
    FeedScope scope = FeedScope.all,
  }) async {
    try {
      return await _remote.fetchPosts(
        offset: offset,
        limit: limit,
        category: category,
        search: search,
        originNeighborhoodId: originNeighborhoodId,
        scope: scope,
      );
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<Post> getPost(
    String id, {
    String? originNeighborhoodId,
  }) async {
    try {
      return await _remote.fetchPost(
        id,
        originNeighborhoodId: originNeighborhoodId,
      );
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<Post> createRequest({
    required bool isAnonymous,
    required bool urgent,
    required String? neighborhoodId,
    String? title,
    String? description,
    String? category,
    NeedCategory? anonymousCategory,
    NeedKind? anonymousNeed,
    int? anonymousQuantity,
    String? image,
  }) async {
    final Map<String, dynamic> payload;
    if (isAnonymous) {
      if (anonymousCategory == null ||
          anonymousNeed == null ||
          anonymousQuantity == null ||
          anonymousQuantity < 1 ||
          anonymousQuantity > 100) {
        throw const ServerFailure(
          'أكمل التصنيف ونوع الحاجة والكمية بين 1 و100.',
        );
      }
      // Strict structured anonymous payload. No free text, photo, tag,
      // location string or caller coordinate is ever sent.
      payload = {
        'type': 'REQUEST',
        'isAnonymous': true,
        'anonymousCategoryCode': anonymousCategory.code,
        'anonymousNeedCode': anonymousNeed.code,
        'anonymousQuantity': anonymousQuantity,
        'urgent': urgent,
        if (neighborhoodId != null && neighborhoodId.isNotEmpty)
          'neighborhoodId': neighborhoodId,
      };
    } else {
      final cleanTitle = title?.trim() ?? '';
      final cleanCategory = category?.trim() ?? '';
      if (cleanTitle.isEmpty || cleanCategory.isEmpty) {
        throw const ServerFailure('أدخل عنوان الطلب والفئة.');
      }
      payload = {
        'type': 'REQUEST',
        'isAnonymous': false,
        'title': cleanTitle,
        'category': cleanCategory,
        'urgent': urgent,
        if (description != null && description.trim().isNotEmpty)
          'description': description.trim(),
        if (image != null && image.trim().isNotEmpty) 'image': image.trim(),
        if (neighborhoodId != null && neighborhoodId.isNotEmpty)
          'neighborhoodId': neighborhoodId,
      };
    }

    try {
      return await _remote.createPost(payload);
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<String> uploadRequestImage({
    required String filePath,
    required String fileName,
  }) async {
    try {
      return await _remote.uploadRequestImage(
        filePath: filePath,
        fileName: fileName,
      );
    } on DioException catch (error) {
      throw mapDioException(error);
    } on StateError {
      throw const ServerFailure('تعذر رفع الصورة. حاول مرة أخرى.');
    }
  }

  @override
  Future<void> reopenPost({
    required String postId,
    required String cancelledSwapId,
  }) async {
    try {
      await _remote.reopenPost(postId, cancelledSwapId);
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<List<Neighborhood>> getNeighborhoods() async {
    try {
      return await _remote.fetchNeighborhoods();
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }
}
