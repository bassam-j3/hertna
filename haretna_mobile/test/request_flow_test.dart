import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/core/network/api_failure.dart';
import 'package:haretna_mobile/core/network/auth_interceptor.dart';
import 'package:haretna_mobile/core/network/photo_part.dart';
import 'package:haretna_mobile/core/session/auth_session_manager.dart';
import 'package:haretna_mobile/core/storage/secure_storage_service.dart';
import 'package:haretna_mobile/features/posts/data/datasources/posts_remote_data_source.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/presentation/screens/post_detail_screen.dart';
import 'package:haretna_mobile/features/swaps/data/repositories/swaps_repository_impl.dart';

import 'fakes/fake_repositories.dart';
import 'fakes/json_adapter.dart';
import 'helpers.dart';

const _png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0];

Post _post(PostAvailability availability) => Post(
      id: 'p1',
      title: 'إبرة مسكن',
      description: '',
      category: 'طبي',
      urgent: false,
      location: '',
      isAnonymous: false,
      availability: availability,
    );

/// Serves whatever state the server would report at the time of each read.
class _LivePosts extends FakePostsRepository {
  PostAvailability availability = PostAvailability.open;

  @override
  Future<Post> getPost(String id, {String? originNeighborhoodId}) async =>
      _post(availability);
}

void main() {
  setUpAll(configureTestFonts);

  DioException refused(int status, Object? body) {
    final options = RequestOptions(path: '/x');
    return DioException(
      requestOptions: options,
      type: DioExceptionType.badResponse,
      response: Response<dynamic>(
        requestOptions: options,
        statusCode: status,
        data: body,
      ),
    );
  }

  group('create request', () {
    for (final isAnonymous in [false, true]) {
      test('medical request is sent whole (anonymous: $isAnonymous)', () async {
        final adapter = JsonAdapter((_) => (
              status: 201,
              body: backendPost(id: 'n', title: 'إبرة مسكن', category: 'طبي'),
            ));
        final post =
            await PostsRepositoryImpl(PostsRemoteDataSource(jsonDio(adapter)))
                .createRequest(
          isAnonymous: isAnonymous,
          assistanceType: AssistanceKind.donation,
          urgent: false,
          neighborhoodId: 'n1',
          title: 'إبرة مسكن',
          description: 'إبرة مسكن ألم لمريض ديسك',
          category: 'طبي',
        );
        expect(post.id, 'n');
        expect(adapter.requests.single.data, {
          'type': 'REQUEST',
          'isAnonymous': isAnonymous,
          'assistanceType': 'DONATION',
          'title': 'إبرة مسكن',
          'category': 'طبي',
          'urgent': false,
          'description': 'إبرة مسكن ألم لمريض ديسك',
          'neighborhoodId': 'n1',
        });
      });
    }

    test('a refusal names the field; unknown bodies keep the generic text', () {
      String message(Object? body) => mapDioException(refused(400, body)).message;
      const generic = 'بيانات الطلب غير صالحة. راجع الحقول وأعد المحاولة.';
      expect(message({'code': 'REQUEST_INVALID', 'detail': 'TITLE_REQUIRED'}),
          'عنوان الطلب مطلوب.');
      expect(
          message(
              {'code': 'REQUEST_INVALID', 'detail': 'NEIGHBORHOOD_INVALID'}),
          contains('الحي المختار لم يعد متاحاً'));
      expect(message({'code': 'POST_ANONYMOUS_UNAVAILABLE'}),
          contains('نسخة الخادم أقدم'));
      for (final body in [
        null,
        'text',
        {'detail': 7},
        {'detail': 'SOMETHING_NEW', 'code': 'REQUEST_INVALID'},
      ]) {
        expect(message(body), generic);
      }
    });
  });

  group('photo part', () {
    late Directory dir;
    setUp(() => dir = Directory.systemTemp.createTempSync('haretna_photo'));
    tearDown(() => dir.deleteSync(recursive: true));
    String write(String name, List<int> bytes) =>
        (File('${dir.path}/$name')..writeAsBytesSync(bytes)).path;

    test('declares the real type even when the name lies', () async {
      final part = await photoPart(write('IMG_1.jpg', _png));
      expect(part.contentType.toString(), 'image/png');
      expect(part.filename, 'photo.png');
    });

    test('refuses other files and oversize photos before sending', () async {
      await expectLater(
        photoPart(write('a.jpg', 'ftypheic'.codeUnits)),
        throwsA(isA<Failure>()
            .having((f) => f.message, 'message', photoTypeMessage)),
      );
      await expectLater(
        photoPart(write('b.png', [..._png, ...List.filled(maxPhotoBytes, 0)])),
        throwsA(isA<Failure>()
            .having((f) => f.message, 'message', photoTooLargeMessage)),
      );
    });

    test('is sent again after a token refresh', () async {
      final storage =
          SecureStorageService.withStore(MemorySecureKeyValueStore());
      const old = StoredSession(
          accessToken: 'old', refreshToken: 'r', sessionId: 's');
      await storage.saveSession(old);
      final sessions = AuthSessionManager(
        storage,
        (_) async => const StoredSession(
            accessToken: 'new', refreshToken: 'r2', sessionId: 's'),
      );
      addTearDown(sessions.dispose);
      final adapter = JsonAdapter(
        (options) => options.headers['Authorization'] == 'Bearer new'
            ? (status: 201, body: {'url': '/api/media/1'})
            : (status: 401, body: {'code': 'AUTH_INVALID_TOKEN'}),
      );
      final dio = jsonDio(adapter);
      dio.interceptors.add(AuthInterceptor(storage, sessions, dio));
      final url = await PostsRepositoryImpl(PostsRemoteDataSource(dio))
          .uploadRequestImage(
              filePath: write('a.png', _png), fileName: 'a.png');
      expect(url, '/api/media/1');
      expect(adapter.requests, hasLength(2));
    });
  });

  test('a refusal after a token refresh is reported as itself', () async {
    final storage = SecureStorageService.withStore(MemorySecureKeyValueStore());
    await storage.saveSession(const StoredSession(
        accessToken: 'old', refreshToken: 'r', sessionId: 's'));
    final sessions = AuthSessionManager(
      storage,
      (_) async => const StoredSession(
          accessToken: 'new', refreshToken: 'r2', sessionId: 's'),
    );
    addTearDown(sessions.dispose);
    final dio = jsonDio(JsonAdapter(
      (options) => options.headers['Authorization'] == 'Bearer new'
          ? (status: 409, body: {'detail': 'REQUEST_NOT_OPEN'})
          : (status: 401, body: null),
    ));
    dio.interceptors.add(AuthInterceptor(storage, sessions, dio));
    Object? error;
    try {
      await dio.post<dynamic>('/swaps', data: {'postId': 'p1'});
    } on DioException catch (e) {
      error = mapDioException(e);
    }
    expect(error, isA<ConflictFailure>());
    expect((error! as ConflictFailure).detail, 'REQUEST_NOT_OPEN');
  });

  group('post detail', () {
    Future<void> pump(
      WidgetTester tester,
      _LivePosts posts,
      FakeSwapsRepository swaps,
    ) async {
      useTallSurface(tester);
      final router = GoRouter(
        initialLocation: '/posts/p1',
        routes: [
          GoRoute(
            path: '/posts/:id',
            builder: (_, __) => const PostDetailScreen(postId: 'p1'),
          ),
          GoRoute(
            path: '/exchanges/:id',
            builder: (context, _) => Scaffold(
              body: TextButton(
                onPressed: () => context.pop(),
                child: const Text('exchange'),
              ),
            ),
          ),
          GoRoute(
            path: '/swaps',
            builder: (_, __) => const Scaffold(body: Text('my swaps')),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(ProviderScope(
        overrides: [
          authOverride(),
          postsRepositoryProvider.overrideWithValue(posts),
          swapsRepositoryProvider.overrideWithValue(swaps),
        ],
        child: MaterialApp.router(routerConfig: router),
      ));
      await tester.pumpAndSettle();
    }

    Future<void> apply(WidgetTester tester) async {
      await tester.tap(find.text('تقديم عرض مساعدة'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('تقديم العرض'));
      await tester.pumpAndSettle();
    }

    testWidgets('can apply again after coming back from the exchange',
        (tester) async {
      final swaps = FakeSwapsRepository();
      await pump(tester, _LivePosts(), swaps);
      for (var round = 0; round < 2; round++) {
        await apply(tester);
        await tester.tap(find.text('exchange'));
        await tester.pumpAndSettle();
      }
      expect(swaps.appliedPostIds, ['p1', 'p1']);
      expect(find.text('تقديم عرض مساعدة'), findsOneWidget);
    });

    testWidgets('stops offering to apply once the request is closed',
        (tester) async {
      final posts = _LivePosts();
      await pump(tester, posts, FakeSwapsRepository());
      await apply(tester);
      posts.availability = PostAvailability.closed;
      await tester.tap(find.text('exchange'));
      await tester.pumpAndSettle();
      expect(find.text('تقديم عرض مساعدة'), findsNothing);
      expect(find.byKey(const Key('request_not_open')), findsOneWidget);
    });

    testWidgets('a duplicate application explains itself and links to it',
        (tester) async {
      final failure = mapDioException(
        refused(409, {'detail': 'APPLICATION_ALREADY_ACTIVE'}),
      );
      await pump(
        tester,
        _LivePosts(),
        FakeSwapsRepository()..applyFailure = failure,
      );
      await apply(tester);
      expect(find.textContaining('لديك عرض قائم'), findsOneWidget);
      expect(find.textContaining('تغيّرت البيانات على الخادم'), findsNothing);
      await tester.tap(find.text('مبادلاتي'));
      await tester.pumpAndSettle();
      expect(find.text('my swaps'), findsOneWidget);
    });
  });
}
