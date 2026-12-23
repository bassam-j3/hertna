import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/features/posts/data/datasources/posts_remote_data_source.dart';
import 'package:haretna_mobile/features/posts/data/models/post_model.dart';
import 'package:haretna_mobile/features/posts/data/repositories/posts_repository_impl.dart';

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
  test('anonymous creation sends the same text but never media or location',
      () async {
    final remote = _CapturingDataSource();
    final repository = PostsRepositoryImpl(remote);

    await repository.createRequest(
      isAnonymous: true,
      assistanceType: AssistanceKind.donation,
      urgent: true,
      neighborhoodId: 'n1',
      title: '  حليب أطفال ',
      description: ' لرضيع ',
      category: 'طعام',
      image: '/api/media/private',
    );

    expect(remote.lastPayload, {
      'type': 'REQUEST',
      'isAnonymous': true,
      'assistanceType': 'DONATION',
      'title': 'حليب أطفال',
      'description': 'لرضيع',
      'category': 'طعام',
      'urgent': true,
      'neighborhoodId': 'n1',
    });
  });

  test('ordinary request is explicitly REQUEST and carries only allowed fields',
      () async {
    final remote = _CapturingDataSource();
    final repository = PostsRepositoryImpl(remote);

    await repository.createRequest(
      isAnonymous: false,
      assistanceType: AssistanceKind.loan,
      urgent: false,
      neighborhoodId: 'n1',
      title: '  عنوان الطلب  ',
      description: '  وصف  ',
      category: 'أدوات',
    );

    final payload = remote.lastPayload!;
    expect(payload['type'], 'REQUEST');
    expect(payload['isAnonymous'], isFalse);
    expect(payload['assistanceType'], 'LOAN');
    expect(payload['title'], 'عنوان الطلب');
    expect(payload['description'], 'وصف');
    expect(payload['category'], 'أدوات');
    expect(payload.containsValue('OFFER'), isFalse);
    expect(payload.containsKey('image'), isFalse);
  });

  test('an anonymous request without a title is rejected before any request',
      () async {
    final remote = _CapturingDataSource();
    final repository = PostsRepositoryImpl(remote);

    await expectLater(
      repository.createRequest(
        isAnonymous: true,
        assistanceType: AssistanceKind.donation,
        urgent: false,
        neighborhoodId: 'n1',
        title: '  ',
        category: 'طعام',
      ),
      throwsA(isA<Failure>()),
    );
    expect(remote.lastPayload, isNull);
  });
}
