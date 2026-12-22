import '../../domain/entities/category_filter.dart';
import '../../domain/entities/post.dart';

enum PostsStatus { initial, loading, loaded, error }

const Object _unset = Object();

/// Feed state shared by Home and the neighborhood map.
///
/// * [searchQuery] is sent to the server (`search`, title/description).
/// * [originNeighborhoodId] is sent to the server (`originNeighborhoodId`)
///   so it can compute the coarse [DistanceBand] of every post; it is the
///   viewer's own neighborhood, not a filter.
/// * [selectedCategory], [selectedNeighborhoodId] and [selectedBand] are
///   applied on the client: the API has no neighborhood/band filter and its
///   category filter is an exact match over inconsistent free text (see
///   [CategoryFilter]).
class PostsState {
  final PostsStatus status;
  final List<Post> posts;
  final CategoryFilter? selectedCategory;
  final String? selectedNeighborhoodId;
  final DistanceBand? selectedBand;
  final String searchQuery;
  final String? originNeighborhoodId;
  final String? errorMessage;
  final bool isRefreshing;
  final bool isLoadingMore;
  final bool hasMore;

  const PostsState({
    this.status = PostsStatus.initial,
    this.posts = const [],
    this.selectedCategory,
    this.selectedNeighborhoodId,
    this.selectedBand,
    this.searchQuery = '',
    this.originNeighborhoodId,
    this.errorMessage,
    this.isRefreshing = false,
    this.isLoadingMore = false,
    this.hasMore = true,
  });

  bool get isLoading => status == PostsStatus.loading && !isRefreshing;

  bool get hasClientFilters =>
      selectedCategory != null ||
      selectedNeighborhoodId != null ||
      selectedBand != null;

  bool get hasActiveFilters => hasClientFilters || searchQuery.isNotEmpty;

  bool matches(Post post) {
    final category = selectedCategory;
    if (category != null && !category.matches(post)) return false;
    final neighborhood = selectedNeighborhoodId;
    if (neighborhood != null && post.neighborhood?.id != neighborhood) {
      return false;
    }
    final band = selectedBand;
    if (band != null && post.distanceBand != band) return false;
    return true;
  }

  List<Post> get visiblePosts {
    if (!hasClientFilters) return posts;
    return posts.where(matches).toList(growable: false);
  }

  PostsState copyWith({
    PostsStatus? status,
    List<Post>? posts,
    Object? selectedCategory = _unset,
    Object? selectedNeighborhoodId = _unset,
    Object? selectedBand = _unset,
    String? searchQuery,
    Object? originNeighborhoodId = _unset,
    Object? errorMessage = _unset,
    bool? isRefreshing,
    bool? isLoadingMore,
    bool? hasMore,
  }) {
    return PostsState(
      status: status ?? this.status,
      posts: posts ?? this.posts,
      selectedCategory: identical(selectedCategory, _unset)
          ? this.selectedCategory
          : selectedCategory as CategoryFilter?,
      selectedNeighborhoodId: identical(selectedNeighborhoodId, _unset)
          ? this.selectedNeighborhoodId
          : selectedNeighborhoodId as String?,
      selectedBand: identical(selectedBand, _unset)
          ? this.selectedBand
          : selectedBand as DistanceBand?,
      searchQuery: searchQuery ?? this.searchQuery,
      originNeighborhoodId: identical(originNeighborhoodId, _unset)
          ? this.originNeighborhoodId
          : originNeighborhoodId as String?,
      errorMessage: identical(errorMessage, _unset)
          ? this.errorMessage
          : errorMessage as String?,
      isRefreshing: isRefreshing ?? this.isRefreshing,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      hasMore: hasMore ?? this.hasMore,
    );
  }
}
