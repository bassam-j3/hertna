import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/posts_repository_impl.dart';
import '../../domain/entities/neighborhood.dart';
import '../../domain/entities/post.dart';
import '../../domain/repositories/posts_repository.dart';
import 'posts_state.dart';

final neighborhoodsProvider =
    FutureProvider.autoDispose<List<Neighborhood>>((ref) async {
  return ref.watch(postsRepositoryProvider).getNeighborhoods();
});

final postsControllerProvider =
    StateNotifierProvider<PostsController, PostsState>((ref) {
  ref.watch(sessionEpochProvider);
  final controller = PostsController(ref.watch(postsRepositoryProvider));
  return controller;
});

final postDetailProvider = FutureProvider.autoDispose
    .family<Post, ({String id, String? originNeighborhoodId})>((ref, args) {
  ref.watch(sessionEpochProvider);
  return ref.watch(postsRepositoryProvider).getPost(
        args.id,
        originNeighborhoodId: args.originNeighborhoodId,
      );
});

class PostsController extends StateNotifier<PostsState> {
  final PostsRepository _repository;
  static const int _pageSize = 20;

  PostsController(this._repository) : super(const PostsState()) {
    Future<void>.microtask(loadFirstPage);
  }

  Future<void> loadFirstPage() async {
    if (state.status == PostsStatus.loading && state.posts.isNotEmpty) return;
    state = state.copyWith(
      status: PostsStatus.loading,
      errorMessage: null,
      isRefreshing: state.posts.isNotEmpty,
    );
    try {
      final posts = await _repository.getPosts(
        offset: 0,
        limit: _pageSize,
        category: state.selectedCategory,
        search: state.searchQuery,
        originNeighborhoodId: state.selectedNeighborhoodId,
      );
      if (!mounted) return;
      state = state.copyWith(
        status: PostsStatus.loaded,
        posts: posts,
        errorMessage: null,
        isRefreshing: false,
        hasMore: posts.length == _pageSize,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        status: PostsStatus.error,
        errorMessage: failure.message,
        isRefreshing: false,
      );
    }
  }

  Future<void> refresh() => loadFirstPage();

  Future<void> loadMore() async {
    if (state.isLoading ||
        state.isRefreshing ||
        state.isLoadingMore ||
        !state.hasMore) {
      return;
    }
    state = state.copyWith(isLoadingMore: true, errorMessage: null);
    try {
      final posts = await _repository.getPosts(
        offset: state.posts.length,
        limit: _pageSize,
        category: state.selectedCategory,
        search: state.searchQuery,
        originNeighborhoodId: state.selectedNeighborhoodId,
      );
      if (!mounted) return;
      final existing = state.posts.map((post) => post.id).toSet();
      final merged = [
        ...state.posts,
        ...posts.where((post) => !existing.contains(post.id)),
      ];
      state = state.copyWith(
        posts: merged,
        isLoadingMore: false,
        hasMore: posts.length == _pageSize,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        isLoadingMore: false,
        errorMessage: failure.message,
      );
    }
  }

  void setCategory(String? category) {
    if (state.selectedCategory == category) return;
    state = state.copyWith(selectedCategory: category, posts: const []);
    loadFirstPage();
  }

  void setNeighborhood(String? neighborhoodId) {
    if (state.selectedNeighborhoodId == neighborhoodId) return;
    state = state.copyWith(
      selectedNeighborhoodId: neighborhoodId,
      posts: const [],
    );
    loadFirstPage();
  }

  void setBand(DistanceBand? band) {
    state = state.copyWith(selectedBand: band);
  }

  void search(String query) {
    final clean = query.trim();
    if (state.searchQuery == clean) return;
    state = state.copyWith(searchQuery: clean, posts: const []);
    loadFirstPage();
  }

  Future<String?> createRequest({
    required bool isAnonymous,
    required bool urgent,
    required String? neighborhoodId,
    String? title,
    String? description,
    String? category,
    NeedCategory? anonymousCategory,
    NeedKind? anonymousNeed,
    int? anonymousQuantity,
  }) async {
    try {
      await _repository.createRequest(
        isAnonymous: isAnonymous,
        urgent: urgent,
        neighborhoodId: neighborhoodId,
        title: title,
        description: description,
        category: category,
        anonymousCategory: anonymousCategory,
        anonymousNeed: anonymousNeed,
        anonymousQuantity: anonymousQuantity,
      );
      await loadFirstPage();
      return null;
    } on Failure catch (failure) {
      return failure.message;
    }
  }
}
