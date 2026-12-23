import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/posts_repository_impl.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../domain/entities/category_filter.dart';
import '../../../swaps/domain/entities/swap.dart' show AssistanceKind;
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
  // Rebuilt on login/logout/account switch: the feed, the 'طلباتي' list,
  // the scope and every filter start over for the new session.
  ref.watch(sessionEpochProvider);
  // read, never watch: the origin only seeds the controller; a new session
  // bumps the epoch above and rebuilds the controller anyway.
  final user = ref.read(authControllerProvider).user;
  final controller = PostsController(
    ref.watch(postsRepositoryProvider),
    originNeighborhoodId: user?.neighborhoodId,
    viewerId: user?.id,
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

typedef _Page = ({List<Post> posts, int rawCount, bool hasMore});

class PostsController extends StateNotifier<PostsState> {
  final PostsRepository _repository;
  static const int _pageSize = 20;

  /// While a client-side filter hides most of a page, keep fetching pages
  /// until at least this many posts are visible...
  static const int _minVisibleWhileFiltering = 8;

  /// ...but never more than this many extra pages per filter change.
  static const int _maxTopUpPages = 4;

  /// The signed-in viewer's id; their own named requests never appear in the
  /// public feed even when an older API omits `viewerIsOwner`.
  final String? viewerId;

  /// The viewer's own neighborhood: where distances start from by default.
  final String? homeNeighborhoodId;

  PostsController(
    this._repository, {
    String? originNeighborhoodId,
    this.viewerId,
  })  : homeNeighborhoodId = originNeighborhoodId,
        super(PostsState(originNeighborhoodId: originNeighborhoodId)) {
    Future<void>.microtask(loadFirstPage);
  }

  bool _isCurrent(String query, FeedScope scope, String? origin) =>
      state.searchQuery == query &&
      state.scope == scope &&
      state.originNeighborhoodId == origin;

  Future<void> loadFirstPage() async {
    if (state.status == PostsStatus.loading && state.posts.isNotEmpty) return;
    final query = state.searchQuery;
    final scope = state.scope;
    final origin = state.originNeighborhoodId;
    state = state.copyWith(
      status: PostsStatus.loading,
      errorMessage: null,
      isRefreshing: state.posts.isNotEmpty,
    );
    try {
      final page = await _fetchPage(offset: 0, search: query, scope: scope);
      if (!mounted) return;
      // A newer search or scope switch superseded this response.
      if (!_isCurrent(query, scope, origin)) return;
      state = state.copyWith(
        status: PostsStatus.loaded,
        posts: page.posts,
        rawCount: page.rawCount,
        errorMessage: null,
        isRefreshing: false,
        hasMore: page.hasMore,
      );
      await _topUp();
    } on Failure catch (failure) {
      if (!mounted) return;
      if (!_isCurrent(query, scope, origin)) return;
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
    final scope = state.scope;
    final origin = state.originNeighborhoodId;
    state = state.copyWith(isLoadingMore: true, errorMessage: null);
    try {
      final page = await _fetchPage(
        offset: state.rawCount,
        search: query,
        scope: scope,
      );
      if (!mounted) return;
      if (!_isCurrent(query, scope, origin)) {
        state = state.copyWith(isLoadingMore: false);
        return;
      }
      final existing = state.posts.map((post) => post.id).toSet();
      final merged = [
        ...state.posts,
        ...page.posts.where((post) => !existing.contains(post.id)),
      ];
      state = state.copyWith(
        posts: merged,
        rawCount: state.rawCount + page.rawCount,
        isLoadingMore: false,
        hasMore: page.hasMore,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        isLoadingMore: false,
        errorMessage: failure.message,
      );
    }
  }

  /// One server page of [scope].
  ///
  /// The client also enforces each list's contract, so an API that predates
  /// the current feed contract cannot show the wrong rows: the public feed
  /// lists only OPEN requests of OTHER neighbors (the viewer's own requests
  /// and any request the server reports in a non-OPEN state are dropped), and
  /// 'طلباتي' keeps only rows the server says the viewer owns (an API that
  /// ignores `scope` returns the public feed instead). Paging still counts the
  /// raw server rows.
  Future<_Page> _fetchPage({
    required int offset,
    required String search,
    required FeedScope scope,
  }) async {
    final rows = await _repository.getPosts(
      offset: offset,
      limit: _pageSize,
      search: search,
      originNeighborhoodId: state.originNeighborhoodId,
      scope: scope,
    );
    final posts = rows
        .where(
          (post) => scope == FeedScope.mine
              ? post.viewerIsOwner
              : _belongsInPublicFeed(post),
        )
        .toList(growable: false);
    return (
      posts: posts,
      rawCount: rows.length,
      hasMore: rows.length == _pageSize,
    );
  }

  bool _belongsInPublicFeed(Post post) {
    if (post.viewerIsOwner) return false;
    final viewer = viewerId;
    if (viewer != null && viewer.isNotEmpty && post.user?.id == viewer) {
      return false;
    }
    final availability = post.availability;
    return availability == null || availability == PostAvailability.open;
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
      final before = state.rawCount;
      await loadMore();
      if (!mounted || state.rawCount == before) return;
    }
  }

  /// Switches between the public feed ('كل الطلبات') and the viewer's own
  /// requests ('طلباتي'). Neighborhood and distance filters do not apply to
  /// one's own requests, so they are cleared when entering 'طلباتي'; the
  /// category and search filters carry over.
  void setScope(FeedScope scope) {
    if (state.scope == scope) return;
    final mine = scope == FeedScope.mine;
    state = state.copyWith(
      scope: scope,
      status: PostsStatus.initial,
      posts: const [],
      rawCount: 0,
      hasMore: true,
      isLoadingMore: false,
      isRefreshing: false,
      errorMessage: null,
      selectedNeighborhoodId: mine ? null : state.selectedNeighborhoodId,
      selectedBand: mine ? null : state.selectedBand,
    );
    loadFirstPage();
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

  /// Moves the whole view to [neighborhoodId]: its requests, with distances
  /// measured from it. Null returns to every neighborhood, seen from home.
  void switchNeighborhood(String? neighborhoodId) {
    final origin = neighborhoodId ?? homeNeighborhoodId;
    if (!state.isMine &&
        state.selectedNeighborhoodId == neighborhoodId &&
        state.originNeighborhoodId == origin) {
      return;
    }
    // The bands come from the server, so the rows are read again.
    state = state.copyWith(
      scope: FeedScope.all,
      selectedNeighborhoodId: neighborhoodId,
      selectedBand: null,
      originNeighborhoodId: origin,
      status: PostsStatus.initial,
      posts: const [],
      rawCount: 0,
      hasMore: true,
      isLoadingMore: false,
      isRefreshing: false,
      errorMessage: null,
    );
    loadFirstPage();
  }

  void setBand(DistanceBand? band) {
    if (state.selectedBand == band) return;
    state = state.copyWith(selectedBand: band);
    _topUp();
  }

  void search(String query) {
    final clean = query.trim();
    if (state.searchQuery == clean) return;
    state = state.copyWith(searchQuery: clean, posts: const [], rawCount: 0);
    loadFirstPage();
  }

  /// Clears every feed filter ('مسح الفلاتر') and returns to the public feed.
  /// Only a cleared search, scope or distance origin needs a new server page;
  /// the other filters are client-side.
  void resetFilters() {
    final needsReload = state.searchQuery.isNotEmpty ||
        state.isMine ||
        state.originNeighborhoodId != homeNeighborhoodId;
    state = state.copyWith(
      selectedCategory: null,
      selectedNeighborhoodId: null,
      selectedBand: null,
      searchQuery: '',
      originNeighborhoodId: homeNeighborhoodId,
      scope: FeedScope.all,
      posts: needsReload ? const [] : null,
      rawCount: needsReload ? 0 : null,
      hasMore: needsReload ? true : null,
      status: needsReload ? PostsStatus.initial : null,
    );
    if (needsReload) loadFirstPage();
  }

  Future<String?> createRequest({
    required bool isAnonymous,
    required AssistanceKind assistanceType,
    required bool urgent,
    required String? neighborhoodId,
    String? title,
    String? description,
    String? category,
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
        assistanceType: assistanceType,
        urgent: urgent,
        neighborhoodId: neighborhoodId,
        title: title,
        description: description,
        category: category,
        image: image,
      );
      await loadFirstPage();
      return null;
    } on Failure catch (failure) {
      return failure.message;
    }
  }
}
