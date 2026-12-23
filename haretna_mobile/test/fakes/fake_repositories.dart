import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:haretna_mobile/core/errors/failures.dart';
import 'package:haretna_mobile/core/session/auth_session_manager.dart';
import 'package:haretna_mobile/core/storage/secure_storage_service.dart';
import 'package:haretna_mobile/features/auth/domain/entities/auth_session.dart';
import 'package:haretna_mobile/features/auth/domain/entities/user.dart';
import 'package:haretna_mobile/features/auth/domain/repositories/auth_repository.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:haretna_mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:haretna_mobile/features/initiatives/domain/entities/initiative.dart';
import 'package:haretna_mobile/features/initiatives/domain/repositories/initiatives_repository.dart';
import 'package:haretna_mobile/features/notifications/domain/entities/notification_item.dart';
import 'package:haretna_mobile/features/notifications/domain/repositories/notifications_repository.dart';
import 'package:haretna_mobile/features/posts/domain/entities/neighborhood.dart';
import 'package:haretna_mobile/features/posts/domain/entities/post.dart';
import 'package:haretna_mobile/features/posts/domain/repositories/posts_repository.dart';
import 'package:haretna_mobile/features/swaps/domain/entities/swap.dart';
import 'package:haretna_mobile/features/swaps/domain/repositories/swaps_repository.dart';

class MemorySecureKeyValueStore implements SecureKeyValueStore {
  final Map<String, String> values = {};

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async {
    values[key] = value;
  }

  @override
  Future<void> delete(String key) async {
    values.remove(key);
  }
}

const sampleUser = User(
  id: 'u1',
  name: 'أبو محمد',
  phone: '0999999999',
  city: 'مدينة الاختبار',
  neighborhood: 'حي الاختبار',
  neighborhoodId: 'n1',
  role: 'user',
  phoneVerified: true,
  ratingAverage: 4.6,
  ratingCount: 8,
  completedHelpCount: 5,
);

const sampleNeighborhood = Neighborhood(
  id: 'n1',
  city: 'مدينة الاختبار',
  name: 'حي الاختبار',
  slug: 'test-neighborhood',
);

const samplePost = Post(
  id: 'p1',
  title: 'طلب مساعدة في نقل كراسي',
  description: 'نحتاج مساعدة خفيفة لنقل كراسي.',
  category: 'TOOLS',
  urgent: false,
  location: 'قريب',
  isAnonymous: false,
  createdAt: null,
  user: PostAuthor(id: 'u2', name: 'جار'),
  neighborhood: PublicNeighborhood(
    id: 'n1',
    city: 'مدينة الاختبار',
    name: 'حي الاختبار',
    slug: 'test-neighborhood',
  ),
  distanceBand: DistanceBand.sameNeighborhood,
);

const anonymousPost = Post(
  id: 'p2',
  title: 'طلب مجهول',
  description: '',
  category: 'FOOD',
  urgent: true,
  location: '',
  isAnonymous: true,
  anonymousCategory: NeedCategory.food,
  anonymousNeed: NeedKind.item,
  anonymousQuantity: 3,
  distanceBand: DistanceBand.nearby,
);

const sampleSwap = SwapSnapshot(
  id: 's1',
  title: 'تبادل تجريبي',
  status: SwapStatus.accepted,
  version: 2,
  myRole: SwapRole.requester,
  terms: SwapTerms(
    version: 1,
    assistanceKind: AssistanceKind.service,
    returnRequired: false,
    conditions: 'شروط تجريبية',
  ),
  proposedTerms: null,
  confirmationState: SwapConfirmationState(),
  caseHold: false,
  allowedActions: {
    SwapAction.handover,
    SwapAction.cancel,
    SwapAction.disclose,
    SwapAction.grantConsent,
    SwapAction.revokeConsent,
    SwapAction.readCounterpartDisclosures,
  },
  termsHistory: [],
);

const completedSwap = SwapSnapshot(
  id: 's2',
  title: 'تبادل مكتمل',
  status: SwapStatus.completed,
  version: 4,
  myRole: SwapRole.helper,
  terms: SwapTerms(
    version: 2,
    assistanceKind: AssistanceKind.loan,
    returnRequired: true,
    conditions: 'إرجاع سليم',
  ),
  proposedTerms: null,
  confirmationState: SwapConfirmationState(
    handover: ['requester', 'helper'],
    fulfillment: ['requester', 'helper'],
  ),
  caseHold: false,
  allowedActions: {},
  termsHistory: [],
);

const sampleDispute = DisputeCase(
  id: 'd1',
  swapId: 's1',
  phase: DisputePhase.underReview,
  held: true,
  version: 1,
  submissions: [
    DisputeSubmission(
      id: 'sub1',
      authorId: 'u1',
      source: 'SELF',
      visibility: 'SHARED',
      redactedSummary: 'ملخص الإفادة',
    ),
  ],
  decisions: [
    DisputeDecision(
      id: 'dec1',
      version: 1,
      reason: 'قرار مبدئي',
      outcome: DisputeOutcome.resume,
      notices: [
        DisputeNotice(
          partyId: 'u1',
          transport: 'IN_APP',
          deadlineAt: null,
        ),
      ],
    ),
  ],
  evidence: [],
);

AuthState authenticatedState({User user = sampleUser}) {
  return AuthState(status: AuthStatus.authenticated, user: user);
}

AuthState unauthenticatedState({String? error}) {
  return AuthState(
    status: AuthStatus.unauthenticated,
    errorMessage: error,
  );
}

/// Concrete controller subclass used only by widget tests. The controller's
/// state setter is protected, so seeding from a provider override needs this
/// narrow test-only seam.
class FakeAuthController extends AuthController {
  FakeAuthController(
    Ref ref,
    AuthState initial, {
    FakeAuthRepository? repository,
    bool skipSessionCheck = false,
  })  : _skipSessionCheck = skipSessionCheck,
        super(
          ref,
          repository ?? FakeAuthRepository(),
          AuthSessionManager(
            SecureStorageService.withStore(MemorySecureKeyValueStore()),
            (_) async => null,
          ),
        ) {
    state = initial;
  }

  final bool _skipSessionCheck;

  @override
  Future<void> checkSession() async {
    if (_skipSessionCheck) return;
    return super.checkSession();
  }
}

class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository({
    this.currentUser = sampleUser,
    this.loginError,
    this.cachedUser,
  });

  User currentUser;
  final Object? loginError;
  User? cachedUser;
  int clearCount = 0;
  int logoutCount = 0;

  AuthSession _session(User user) => AuthSession(
        accessToken: 'access',
        refreshToken: 'refresh',
        sessionId: 'session',
        user: user,
      );

  Never _fail() => throw loginError!;

  @override
  Future<AuthSession> login({
    required String phone,
    required String password,
  }) async {
    if (loginError != null) _fail();
    return _session(currentUser);
  }

  @override
  Future<AuthSession> activate({
    required String setupToken,
    required String password,
    String? name,
    String? phone,
  }) async {
    if (loginError != null) _fail();
    return _session(currentUser);
  }

  final List<({String name, String phone, String neighborhoodId})> signups = [];

  @override
  Future<AuthSession> signup({
    required String name,
    required String phone,
    required String neighborhoodId,
    required String password,
  }) async {
    if (loginError != null) _fail();
    signups.add((name: name, phone: phone, neighborhoodId: neighborhoodId));
    return _session(currentUser);
  }

  @override
  Future<List<Neighborhood>> getSignupNeighborhoods() async =>
      const [sampleNeighborhood];

  RecoveryReceipt recoveryReceipt =
      (reference: '1A2B3C4D', alreadyOpen: false);
  Failure? recoveryFailure;
  final List<({String mode, String? newPhone})> ownRecoveryRequests = [];

  @override
  Future<RecoveryReceipt> requestOwnRecovery({
    required String mode,
    String? newPhone,
  }) async {
    ownRecoveryRequests.add((mode: mode, newPhone: newPhone));
    if (recoveryFailure != null) throw recoveryFailure!;
    return recoveryReceipt;
  }

  @override
  Future<void> requestRecovery({
    required String phone,
    required String mode,
    String? newPhone,
  }) async {
    if (loginError != null) _fail();
  }

  @override
  Future<void> completeSetup({
    required String setupToken,
    required String password,
  }) async {
    if (loginError != null) _fail();
  }

  @override
  Future<void> completePhoneChange({
    required String setupToken,
    required String password,
  }) async {
    if (loginError != null) _fail();
  }

  @override
  Future<User> getCurrentUser() async => currentUser;

  @override
  Future<User?> readCachedUser() async => cachedUser;

  @override
  Future<List<SessionInfo>> getSessions() async => const [
        SessionInfo(
          id: 'session',
          transport: 'MOBILE',
          clientClass: 'mobile',
          active: true,
          current: true,
        ),
      ];

  @override
  Future<void> logout() async {
    logoutCount++;
  }

  @override
  Future<int> logoutAll() async {
    logoutCount++;
    return 1;
  }

  @override
  Future<void> clearLocalSession() async {
    clearCount++;
  }

  @override
  Future<User> updateProfile({
    String? name,
    String? city,
    String? neighborhood,
    String? bio,
  }) async {
    currentUser = currentUser.copyWith(
      name: name,
      city: city,
      neighborhood: neighborhood,
      bio: bio,
    );
    return currentUser;
  }

  @override
  Future<User> uploadAvatar(String filePath) async => currentUser;
}

class FakePostsRepository implements PostsRepository {
  FakePostsRepository({
    List<Post>? posts,
    List<Post>? myPosts,
    List<Neighborhood>? neighborhoods,
  })  : posts = posts ?? const [samplePost, anonymousPost],
        myPosts = myPosts ?? const [],
        neighborhoods = neighborhoods ?? const [sampleNeighborhood];

  /// Public feed (`GET /posts`).
  final List<Post> posts;

  /// The viewer's own requests (`GET /posts?scope=mine`).
  final List<Post> myPosts;
  final List<Neighborhood> neighborhoods;

  /// Every `getPosts` call, in order.
  final List<({FeedScope scope, String? search, int offset})> getPostsCalls =
      [];
  /// `originNeighborhoodId` of every `getPosts` call, in order.
  final List<String?> origins = [];
  bool? lastIsAnonymous;
  String? lastTitle;
  String? lastDescription;
  String? lastCategory;
  AssistanceKind? lastAssistanceType;
  String? lastNeighborhoodId;
  int createCount = 0;
  String? lastImage;
  bool? lastUrgent;
  int uploadCount = 0;

  @override
  Future<String> uploadRequestImage({
    required String filePath,
    required String fileName,
  }) async {
    uploadCount++;
    return '/api/media/fake-$fileName';
  }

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
    origins.add(originNeighborhoodId);
    final query = search?.trim().toLowerCase() ?? '';
    return (scope == FeedScope.mine ? myPosts : posts)
        .where(
          (post) =>
              query.isEmpty ||
              post.title.toLowerCase().contains(query) ||
              post.description.toLowerCase().contains(query),
        )
        .toList(growable: false);
  }

  @override
  Future<Post> getPost(
    String id, {
    String? originNeighborhoodId,
  }) async {
    return [...posts, ...myPosts].firstWhere((post) => post.id == id);
  }

  @override
  Future<Post> createRequest({
    required bool isAnonymous,
    required AssistanceKind assistanceType,
    required bool urgent,
    required String? neighborhoodId,
    String? title,
    String? description,
    String? category,
    String? image,
  }) async {
    createCount++;
    lastAssistanceType = assistanceType;
    lastImage = image;
    lastUrgent = urgent;
    lastIsAnonymous = isAnonymous;
    lastTitle = title;
    lastDescription = description;
    lastCategory = category;
    lastNeighborhoodId = neighborhoodId;
    return Post(
      id: 'created',
      title: title ?? '',
      description: description ?? '',
      category: category ?? '',
      urgent: urgent,
      location: '',
      isAnonymous: isAnonymous,
      neighborhood: null,
      distanceBand: DistanceBand.unknown,
    );
  }

  @override
  Future<void> reopenPost({
    required String postId,
    required String cancelledSwapId,
  }) async {}

  @override
  Future<List<Neighborhood>> getNeighborhoods() async => neighborhoods;
}

class FakeSwapsRepository implements SwapsRepository {
  FakeSwapsRepository({
    this.swap = sampleSwap,
    this.completed = completedSwap,
    this.dispute = sampleDispute,
  });

  SwapSnapshot swap;
  SwapSnapshot completed;
  DisputeCase dispute;
  int openDisputeCount = 0;
  int rateCount = 0;
  int statusMutationCount = 0;
  int disclosureCount = 0;
  String? lastReopenPostId;
  final List<String> appliedPostIds = [];

  /// Thrown by the next [createApplication] calls when set.
  Failure? applyFailure;

  SwapSnapshot _byId(String id) {
    if (id == completed.id) return completed;
    return swap;
  }

  @override
  Future<MySwaps> getMySwaps() async => MySwaps(
        asRequester: [swap],
        asHelper: const [],
      );

  @override
  Future<SwapSnapshot> getSwap(String id) async => _byId(id);

  @override
  Future<SwapSnapshot> createApplication({
    required String postId,
    DateTime? startDate,
    DateTime? dueDate,
    String? idempotencyKey,
  }) async {
    appliedPostIds.add(postId);
    if (applyFailure != null) throw applyFailure!;
    return swap;
  }

  @override
  Future<SwapSnapshot> accept({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) async {
    statusMutationCount++;
    return swap;
  }

  @override
  Future<void> proposeTerms({
    required String swapId,
    required int expectedVersion,
    required AssistanceKind assistanceKind,
    required bool returnRequired,
    DateTime? plannedStartAt,
    DateTime? dueAt,
    required String conditions,
  }) async {
    statusMutationCount++;
  }

  @override
  Future<void> acknowledgeTerms({
    required String swapId,
    required int version,
    required int expectedVersion,
  }) async {
    statusMutationCount++;
  }

  @override
  Future<void> handover({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) async {
    statusMutationCount++;
  }

  @override
  Future<void> fulfillment({
    required String swapId,
    required int termsVersion,
    required int expectedVersion,
  }) async {
    statusMutationCount++;
  }

  @override
  Future<void> withdraw({
    required String swapId,
    required int expectedVersion,
  }) async {
    statusMutationCount++;
  }

  @override
  Future<void> decline({
    required String swapId,
    required int expectedVersion,
  }) async {
    statusMutationCount++;
  }

  @override
  Future<void> cancel({
    required String swapId,
    required int expectedVersion,
  }) async {
    statusMutationCount++;
  }

  @override
  Future<void> reopen({
    required String swapId,
    required String postId,
  }) async {
    statusMutationCount++;
    lastReopenPostId = postId;
  }

  @override
  Future<DisclosureSnapshotResult> publishDisclosure({
    required String swapId,
    required DisclosureScope scope,
    String? meetingPoint,
  }) async {
    disclosureCount++;
    final failure = disclosureFailure;
    if (failure != null) throw failure;
    _pendingMeetingPoint = meetingPoint;
    return const DisclosureSnapshotResult(snapshotId: 'snap1', version: 1);
  }

  String? _pendingMeetingPoint;
  final List<({String action, DisclosureScope scope})> consentCalls = [];

  @override
  Future<void> grantConsent({
    required String swapId,
    required DisclosureScope scope,
    required String snapshotId,
  }) async {
    disclosureCount++;
    final failure = disclosureFailure;
    if (failure != null) throw failure;
    consentCalls.add((action: 'grant', scope: scope));
    ownDisclosures = ownDisclosures?.withScope(
      scope,
      scope == DisclosureScope.meetingPoint ? _pendingMeetingPoint : null,
    );
  }

  @override
  Future<void> revokeConsent({
    required String swapId,
    required DisclosureScope scope,
  }) async {
    disclosureCount++;
    final failure = disclosureFailure;
    if (failure != null) throw failure;
    consentCalls.add((action: 'revoke', scope: scope));
    ownDisclosures = ownDisclosures?.withoutScope(scope);
  }

  CounterpartDisclosures counterpartDisclosures = const CounterpartDisclosures(
    identity: DisclosureIdentity(name: 'جار'),
    phone: '0900000000',
    meetingPoint: 'مدخل البناء',
  );
  int counterpartReads = 0;

  @override
  Future<CounterpartDisclosures> getCounterpartDisclosures(
      String swapId) async {
    counterpartReads++;
    return counterpartDisclosures;
  }

  /// Server-side own grants; null simulates an API without the read.
  OwnDisclosures? ownDisclosures = OwnDisclosures.empty;

  /// When set, the next publish/grant/revoke fails with it.
  Failure? disclosureFailure;

  @override
  Future<OwnDisclosures?> getOwnDisclosures(String swapId) async =>
      ownDisclosures;

  @override
  Future<void> rate({
    required String swapId,
    required int rating,
    String? comment,
  }) async {
    rateCount++;
  }

  @override
  Future<DisputeCase> openDispute(String swapId) async {
    openDisputeCount++;
    return dispute;
  }

  @override
  Future<DisputeCase> getDispute(String caseId) async => dispute;

  @override
  Future<void> addSubmission({
    required String caseId,
    required String redactedSummary,
  }) async {}

  @override
  Future<String> uploadEvidence({
    required String filePath,
    required String fileName,
  }) async {
    return 'stored-object';
  }

  @override
  Future<void> addEvidence({
    required String caseId,
    required String storedObjectId,
  }) async {}

  @override
  Future<({Uint8List bytes, String? mediaType})> readEvidence({
    required String caseId,
    required String evidenceId,
  }) async {
    return (bytes: Uint8List.fromList(const [1, 2, 3]), mediaType: 'image/png');
  }

  @override
  Future<void> appeal({
    required String caseId,
    required String reason,
  }) async {}
}

class FakeNotificationsRepository implements NotificationsRepository {
  FakeNotificationsRepository({this.items = const []});

  List<NotificationItem> items;

  /// Number of `GET /notifications` reads.
  int fetchCount = 0;

  @override
  Future<List<NotificationItem>> getNotifications() async {
    fetchCount++;
    return items;
  }

  @override
  Future<NotificationItem?> markAsRead(String id) async {
    for (final item in items) {
      if (item.id == id) return item.copyWith(isRead: true);
    }
    return null;
  }

  @override
  Future<void> markAllAsRead() async {}

  @override
  Future<int> deleteNotification(String id) async => 0;

  @override
  Future<int> clearAllNotifications() async => 0;
}

/// Keeps membership like the server does, so reads reflect earlier actions.
class FakeInitiativesRepository implements InitiativesRepository {
  FakeInitiativesRepository(this.items);

  List<Initiative> items;
  Failure? listFailure;
  Failure? joinFailure;
  String? venue = 'حديقة الحي';
  int listCount = 0;
  final List<String> calls = [];

  @override
  Future<List<Initiative>> getInitiatives() async {
    listCount++;
    if (listFailure != null) throw listFailure!;
    return items;
  }

  @override
  Future<Initiative> getInitiative(String id) async =>
      items.firstWhere((item) => item.id == id);

  void _setJoined(String id, bool joined) {
    items = [
      for (final item in items)
        if (item.id == id)
          Initiative(
            id: item.id,
            title: item.title,
            description: item.description,
            categoryLabel: item.categoryLabel,
            status: item.status,
            neighborhoodId: item.neighborhoodId,
            neighborhoodLabel: item.neighborhoodLabel,
            participantCount: item.participantCount + (joined ? 1 : -1),
            capacity: item.capacity,
            isJoined: joined,
            startsAt: item.startsAt,
          )
        else
          item,
    ];
  }

  @override
  Future<void> join(String id) async {
    calls.add('join:$id');
    if (joinFailure != null) throw joinFailure!;
    _setJoined(id, true);
  }

  @override
  Future<void> leave(String id) async {
    calls.add('leave:$id');
    _setJoined(id, false);
  }

  @override
  Future<String?> getVenue(String id) async => venue;
}
