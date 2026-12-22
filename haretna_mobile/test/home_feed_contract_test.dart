import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/controllers/posts_controller.dart';

import 'fakes/fake_repositories.dart';

Post _post(
  String id, {
  String? authorId,
  bool viewerIsOwner = false,
  PostAvailability? availability = PostAvailability.open,
  bool anonymous = false,
}) {
  return Post(
    id: id,
    title: 'طلب $id',
    description: '',
    category: 'TOOLS',
    urgent: false,
    location: '',
    isAnonymous: anonymous,
    user: authorId == null ? null : PostAuthor(id: authorId, name: 'جار'),
    viewerIsOwner: viewerIsOwner,
    availability: availability,
  );
}

/// A server whose rows can change between requests (an exchange gets
/// accepted while the app is open).
class _MutablePostsRepository extends FakePostsRepository {
  _MutablePostsRepository(this.rows, {List<Post> myPosts = const []})
      : super(myPosts: myPosts);

  List<Post> rows;

  @override
  Future<List<Post>> getPosts({
    required int offset,
    int limit = 20,
    String? category,
    String? search,
    String? originNeighborhoodId,
    FeedScope scope = FeedScope.all,
  }) async {
    getPostsCalls.add((scope: scope, search: search, offset: offset));
    if (scope == FeedScope.mine) return myPosts;
    return rows;
  }
}

Future<void> _settle() =>
    Future<void>.delayed(const Duration(milliseconds: 50));

void main() {
  group('public Home feed contract', () {
    test('own open requests are absent from the feed but listed under mine',
        () async {
      final ownFlagged = _post('own-flag', authorId: 'u1', viewerIsOwner: true);
      // Older API: no viewerIsOwner, but the named author is the viewer.
      final ownNamed = _post('own-named', authorId: 'u1');
      final ownAnonymous =
          _post('own-anon', viewerIsOwner: true, anonymous: true);
      final other = _post('other', authorId: 'u2');
      final posts = FakePostsRepository(
        posts: [ownFlagged, ownNamed, ownAnonymous, other],
        myPosts: [ownFlagged, ownNamed, ownAnonymous],
      );
      final controller = PostsController(posts, viewerId: 'u1');
      addTearDown(controller.dispose);
      await _settle();

      expect(controller.state.posts.map((p) => p.id), ['other']);
      // Paging still counts every server row.
      expect(controller.state.rawCount, 4);

      controller.setScope(FeedScope.mine);
      await _settle();
      expect(controller.state.posts.map((p) => p.id),
          ['own-flag', 'own-anon']);
    });

    test('non-OPEN states never show; a missing state is kept', () async {
      final posts = FakePostsRepository(posts: [
        _post('open', authorId: 'u2'),
        _post('legacy', authorId: 'u2', availability: null),
        _post('matched', authorId: 'u2', availability: PostAvailability.matched),
        _post('closed', authorId: 'u2', availability: PostAvailability.closed),
        _post('done', authorId: 'u2', availability: PostAvailability.fulfilled),
        _post('future', authorId: 'u2', availability: PostAvailability.unknown),
      ]);
      final controller = PostsController(posts, viewerId: 'u1');
      addTearDown(controller.dispose);
      await _settle();
      expect(controller.state.posts.map((p) => p.id), ['open', 'legacy']);
    });

    test('a request that becomes MATCHED leaves both feeds on refresh',
        () async {
      // Requester u2 authored the request; helper u1 applied to it. An older
      // API still lists it to its owner without viewerIsOwner.
      final open = _post('clothes', authorId: 'u2');
      final helperServer = _MutablePostsRepository([open]);
      final requesterServer = _MutablePostsRepository(
        [_post('clothes', authorId: 'u2'), _post('other', authorId: 'u3')],
        myPosts: [_post('clothes', authorId: 'u2', viewerIsOwner: true)],
      );
      final helper = PostsController(helperServer, viewerId: 'u1');
      final requester = PostsController(requesterServer, viewerId: 'u2');
      addTearDown(helper.dispose);
      addTearDown(requester.dispose);
      await _settle();
      expect(helper.state.posts.map((p) => p.id), ['clothes']);
      // Even while OPEN the requester never sees their own request.
      expect(requester.state.posts.map((p) => p.id), ['other']);

      // Both parties accepted the terms and confirmed handover.
      final matched = _post(
        'clothes',
        authorId: 'u2',
        availability: PostAvailability.matched,
      );
      helperServer.rows = [matched];
      requesterServer.rows = [
        _post(
          'clothes',
          authorId: 'u2',
          viewerIsOwner: true,
          availability: PostAvailability.matched,
        ),
        _post('other', authorId: 'u3'),
      ];
      await helper.refresh();
      await requester.refresh();
      expect(helper.state.posts, isEmpty);
      expect(requester.state.posts.map((p) => p.id), ['other']);
    });
  });
}
