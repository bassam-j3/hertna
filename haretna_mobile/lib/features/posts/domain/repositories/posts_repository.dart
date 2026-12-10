import '../entities/neighborhood.dart';
import '../entities/post.dart';

abstract class PostsRepository {
  Future<List<Post>> getPosts({
    required int offset,
    int limit = 20,
    String? category,
    String? search,
    String? originNeighborhoodId,
  });

  Future<Post> getPost(
    String id, {
    String? originNeighborhoodId,
  });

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
  });

  Future<void> reopenPost({
    required String postId,
    required String cancelledSwapId,
  });

  Future<List<Neighborhood>> getNeighborhoods();
}
