import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/posts_repository_impl.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/category_filter.dart';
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
  // read, never watch: the origin only seeds the controller; a new session
  // bumps the epoch above and rebuilds the controller anyway.
  final origin = ref.read(authControllerProvider).user?.neighborhoodId;
  final controller = PostsController(
    ref.watch(postsRepositoryProvider),
    originNeighborhoodId: origin,
  );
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

  /// While a client-side filter hides most of a page, keep fetching pages
  /// until at least this many posts are visible...
  static const int _minVisibleWhileFiltering = 8;

  /// ...but never more than this many extra pages per filter change.
  static const int _maxTopUpPages = 4;

  PostsController(
    this._repository, {
    String? originNeighborhoodId,
  }) : super(PostsState(originNeighborhoodId: originNeighborhoodId)) {
    Future<void>.microtask(loadFirstPage);
  }

  Future<void> loadFirstPage() async {
    if (state.status == PostsStatus.loading && state.posts.isNotEmpty) return;
    final query = state.searchQuery;
    state = state.copyWith(
      status: PostsStatus.loading,
      errorMessage: null,
      isRefreshing: state.posts.isNotEmpty,
    );
    try {
      final posts = await _repository.getPosts(
        offset: 0,
        limit: _pageSize,
        search: query,
        originNeighborhoodId: state.originNeighborhoodId,
      );
      if (!mounted) return;
      // A newer search superseded this response.
      if (state.searchQuery != query) return;
      state = state.copyWith(
        status: PostsStatus.loaded,
        posts: posts,
        errorMessage: null,
        isRefreshing: false,
        hasMore: posts.length == _pageSize,
      );
      await _topUp();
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
    final query = state.searchQuery;
    state = state.copyWith(isLoadingMore: true, errorMessage: null);
    try {
      final posts = await _repository.getPosts(
        offset: state.posts.length,
        limit: _pageSize,
        search: query,
        originNeighborhoodId: state.originNeighborhoodId,
      );
      if (!mounted) return;
      if (state.searchQuery != query) {
        state = state.copyWith(isLoadingMore: false);
        return;
      }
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

  /// Client-side filters can hide a whole page; fetch a few more pages so a
  /// selective filter does not look empty while matches exist further on.
  Future<void> _topUp() async {
    for (var page = 0; page < _maxTopUpPages; page++) {
      if (!mounted ||
          !state.hasClientFilters ||
          !state.hasMore ||
          state.visiblePosts.length >= _minVisibleWhileFiltering) {
        return;
      }
      final before = state.posts.length;
      await loadMore();
      if (!mounted || state.posts.length == before) return;
    }
  }

  void setCategory(CategoryFilter? category) {
    if (state.selectedCategory == category) return;
    state = state.copyWith(selectedCategory: category);
    _topUp();
  }

  void setNeighborhood(String? neighborhoodId) {
    if (state.selectedNeighborhoodId == neighborhoodId) return;
    state = state.copyWith(selectedNeighborhoodId: neighborhoodId);
    _topUp();
  }

  void setBand(DistanceBand? band) {
    if (state.selectedBand == band) return;
    state = state.copyWith(selectedBand: band);
    _topUp();
  }

  void search(String query) {
    final clean = query.trim();
    if (state.searchQuery == clean) return;
    state = state.copyWith(searchQuery: clean, posts: const []);
    loadFirstPage();
  }

  /// Clears every feed filter ('مسح الفلاتر'). Only a cleared search needs a
  /// new server page; the other filters are client-side.
  void resetFilters() {
    final hadSearch = state.searchQuery.isNotEmpty;
    state = state.copyWith(
      selectedCategory: null,
      selectedNeighborhoodId: null,
      selectedBand: null,
      searchQuery: '',
      posts: hadSearch ? const [] : null,
    );
    if (hadSearch) loadFirstPage();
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
    String? imageFilePath,
    String? imageFileName,
  }) async {
    try {
      // Photos are for ordinary requests only; an anonymous request never
      // uploads or references media.
      String? image;
      if (!isAnonymous && imageFilePath != null) {
        image = await _repository.uploadRequestImage(
          filePath: imageFilePath,
          fileName: imageFileName ?? imageFilePath.split(RegExp(r'[\\/]')).last,
        );
      }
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
        image: image,
      );
      await loadFirstPage();
      return null;
    } on Failure catch (failure) {
      return failure.message;
    }
  }
}
