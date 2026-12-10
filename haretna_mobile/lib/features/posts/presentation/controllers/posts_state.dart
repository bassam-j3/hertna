import '../../domain/entities/post.dart';

enum PostsStatus { initial, loading, loaded, error }

const Object _unset = Object();

class PostsState {
  final PostsStatus status;
  final List<Post> posts;
  final String? selectedCategory;
  final String? selectedNeighborhoodId;
  final DistanceBand? selectedBand;
  final String searchQuery;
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
    this.errorMessage,
    this.isRefreshing = false,
    this.isLoadingMore = false,
    this.hasMore = true,
  });

  bool get isLoading => status == PostsStatus.loading && !isRefreshing;

  List<Post> get visiblePosts {
    if (selectedBand == null) return posts;
    return posts.where((post) => post.distanceBand == selectedBand).toList();
  }

  PostsState copyWith({
    PostsStatus? status,
    List<Post>? posts,
    Object? selectedCategory = _unset,
    Object? selectedNeighborhoodId = _unset,
    Object? selectedBand = _unset,
    String? searchQuery,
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
          : selectedCategory as String?,
      selectedNeighborhoodId: identical(selectedNeighborhoodId, _unset)
          ? this.selectedNeighborhoodId
          : selectedNeighborhoodId as String?,
      selectedBand: identical(selectedBand, _unset)
          ? this.selectedBand
          : selectedBand as DistanceBand?,
      searchQuery: searchQuery ?? this.searchQuery,
      errorMessage: identical(errorMessage, _unset)
          ? this.errorMessage
          : errorMessage as String?,
      isRefreshing: isRefreshing ?? this.isRefreshing,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      hasMore: hasMore ?? this.hasMore,
    );
  }
}
