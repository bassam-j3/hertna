import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/features/posts/data/datasources/posts_remote_data_source.dart';
import 'package:haretna_mobile/features/posts/data/models/post_model.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';

class _CapturingDataSource extends PostsRemoteDataSource {
  _CapturingDataSource() : super(Dio());

  Map<String, dynamic>? lastPayload;

  @override
  Future<PostModel> createPost(Map<String, dynamic> payload) async {
    lastPayload = payload;
    return PostModel.fromJson({
      'id': 'created',
      'title': '',
      'description': '',
      'category': '',
      'urgent': payload['urgent'] == true,
      'location': '',
      'isAnonymous': payload['isAnonymous'] == true,
      'anonymousCategoryCode': payload['anonymousCategoryCode'],
      'anonymousNeedCode': payload['anonymousNeedCode'],
      'anonymousQuantity': payload['anonymousQuantity'],
    });
  }
}

void main() {
  test('anonymous creation sends no free text, media, tags or coordinates',
      () async {
    final remote = _CapturingDataSource();
    final repository = PostsRepositoryImpl(remote);

    await repository.createRequest(
      isAnonymous: true,
      urgent: true,
      neighborhoodId: 'n1',
      anonymousCategory: NeedCategory.medical,
      anonymousNeed: NeedKind.delivery,
      anonymousQuantity: 7,
      title: 'should be ignored',
      description: 'should be ignored',
      category: 'should be ignored',
    );

    final payload = remote.lastPayload!;
    expect(payload['type'], 'REQUEST');
    expect(payload['isAnonymous'], isTrue);
    expect(payload['anonymousCategoryCode'], 'MEDICAL');
    expect(payload['anonymousNeedCode'], 'DELIVERY');
    expect(payload['anonymousQuantity'], 7);
    expect(payload['urgent'], isTrue);
    expect(payload['neighborhoodId'], 'n1');
    for (final forbidden in [
      'title',
      'description',
      'category',
      'image',
      'tags',
      'location',
      'lat',
      'lng',
      'latitude',
      'longitude',
    ]) {
      expect(payload.containsKey(forbidden), isFalse, reason: forbidden);
    }
  });

  test('ordinary request is explicitly REQUEST and carries only allowed fields',
      () async {
    final remote = _CapturingDataSource();
    final repository = PostsRepositoryImpl(remote);

    await repository.createRequest(
      isAnonymous: false,
      urgent: false,
      neighborhoodId: 'n1',
      title: '  عنوان الطلب  ',
      description: '  وصف  ',
      category: 'أدوات',
    );

    final payload = remote.lastPayload!;
    expect(payload['type'], 'REQUEST');
    expect(payload['isAnonymous'], isFalse);
    expect(payload['title'], 'عنوان الطلب');
    expect(payload['description'], 'وصف');
    expect(payload['category'], 'أدوات');
    expect(payload.containsValue('OFFER'), isFalse);
    expect(payload.containsKey('image'), isFalse);
  });

  test('malformed anonymous structure is rejected before any request',
      () async {
    final remote = _CapturingDataSource();
    final repository = PostsRepositoryImpl(remote);

    await expectLater(
      repository.createRequest(
        isAnonymous: true,
        urgent: false,
        neighborhoodId: 'n1',
        anonymousCategory: NeedCategory.food,
        anonymousNeed: NeedKind.item,
        anonymousQuantity: 0,
      ),
      throwsA(isA<Failure>()),
    );
    expect(remote.lastPayload, isNull);
  });
}
