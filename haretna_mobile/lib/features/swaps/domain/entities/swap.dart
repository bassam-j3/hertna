import 'dart:convert';

enum SwapStatus {
  pending('PENDING', 'بانتظار قرار صاحب الطلب'),
  accepted('ACCEPTED', 'مقبول — بانتظار التسليم'),
  /// After both handovers only a loan stays open, until it is returned.
  active('ACTIVE', 'تم التسليم — لم يكتمل بعد'),
  completed('COMPLETED', 'مكتمل بتحقق ثنائي'),
  cancelled('CANCELLED', 'ملغي');

  final String code;
  final String label;

  const SwapStatus(this.code, this.label);

  static SwapStatus? fromWire(String? value) {
    for (final status in SwapStatus.values) {
      if (status.code == value) return status;
    }
    return null;
  }

  bool get isTerminal =>
      this == SwapStatus.completed || this == SwapStatus.cancelled;

  bool get isLive =>
      this == SwapStatus.accepted || this == SwapStatus.active;
}

enum SwapRole {
  requester('requester', 'صاحب الطلب'),
  helper('helper', 'المساعد');

  final String wire;
  final String label;

  const SwapRole(this.wire, this.label);

  static SwapRole? fromWire(String? value) {
    for (final role in SwapRole.values) {
      if (role.wire == value) return role;
    }
    return null;
  }
}

enum AssistanceKind {
  donation('DONATION', 'تبرع'),
  loan('LOAN', 'إعارة'),
  service('SERVICE', 'خدمة');

  final String code;
  final String label;

  const AssistanceKind(this.code, this.label);

  static AssistanceKind? fromWire(String? value) {
    for (final kind in AssistanceKind.values) {
      if (kind.code == value) return kind;
    }
    return null;
  }
}

enum DisclosureScope {
  identity('IDENTITY', 'الاسم والصورة'),
  phone('PHONE', 'رقم الهاتف'),
  meetingPoint('MEETING_POINT', 'نقطة اللقاء');

  final String code;
  final String label;

  const DisclosureScope(this.code, this.label);

  static DisclosureScope? fromWire(String? value) {
    for (final scope in DisclosureScope.values) {
      if (scope.code == value) return scope;
    }
    return null;
  }
}

enum SwapAction {
  accept('accept'),
  decline('decline'),
  proposeTerms('proposeTerms'),
  withdraw('withdraw'),
  acknowledgeTerms('acknowledgeTerms'),
  handover('handover'),
  fulfillment('fulfillment'),
  cancel('cancel'),
  reopen('reopen'),
  disclose('disclose'),
  grantConsent('grantConsent'),
  revokeConsent('revokeConsent'),
  readCounterpartDisclosures('readCounterpartDisclosures');

  final String wire;

  const SwapAction(this.wire);

  static SwapAction? fromWire(String value) {
    for (final action in SwapAction.values) {
      if (action.wire == value) return action;
    }
    return null;
  }
}

class SwapTerms {
  final int version;
  final AssistanceKind? assistanceKind;
  final bool returnRequired;
  final DateTime? plannedStartAt;
  final DateTime? dueAt;
  final String conditions;
  final String? proposerAlias;
  final DateTime? createdAt;
  final List<String> acknowledgedBy;

  const SwapTerms({
    required this.version,
    required this.assistanceKind,
    required this.returnRequired,
    this.plannedStartAt,
    this.dueAt,
    required this.conditions,
    this.proposerAlias,
    this.createdAt,
    this.acknowledgedBy = const [],
  });

  bool get isLoan => assistanceKind == AssistanceKind.loan;

  static SwapTerms? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final version = raw['version'];
    if (version is! num) return null;
    final ack = raw['acknowledgedBy'];
    return SwapTerms(
      version: version.toInt(),
      assistanceKind: AssistanceKind.fromWire(raw['assistanceKind'] as String?),
      returnRequired: raw['returnRequired'] == true,
      plannedStartAt: _parseDate(raw['plannedStartAt']),
      dueAt: _parseDate(raw['dueAt']),
      conditions: raw['conditions'] as String? ?? '',
      proposerAlias: raw['proposerAlias'] as String?,
      createdAt: _parseDate(raw['createdAt']),
      acknowledgedBy: ack is List
          ? ack.whereType<String>().toList(growable: false)
          : const [],
    );
  }
}

class SwapConfirmationState {
  final List<String> handover;
  final List<String> fulfillment;

  const SwapConfirmationState({
    this.handover = const [],
    this.fulfillment = const [],
  });

  bool handoverBy(String alias) => handover.contains(alias);

  bool fulfillmentBy(String alias) => fulfillment.contains(alias);

  static SwapConfirmationState fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return const SwapConfirmationState();
    List<String> aliases(Object? value) => value is List
        ? value.whereType<String>().toList(growable: false)
        : const [];
    return SwapConfirmationState(
      handover: aliases(raw['handover']),
      fulfillment: aliases(raw['fulfillment']),
    );
  }
}

/// One rating on an exchange, shown to its two participants by role only.
class SwapRating {
  final int rating;
  final String? comment;

  const SwapRating({required this.rating, this.comment});

  static SwapRating? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final rating = raw['rating'];
    if (rating is! num) return null;
    final comment = raw['comment'];
    return SwapRating(
      rating: rating.toInt(),
      comment: comment is String && comment.trim().isNotEmpty
          ? comment.trim()
          : null,
    );
  }
}

class SwapSnapshot {
  final String id;
  final String? title;

  /// The type the requester chose, which the terms inherit; null when the
  /// request never stated one (written by an older app).
  final AssistanceKind? assistanceType;
  final SwapStatus status;
  final int version;
  final SwapRole myRole;
  final SwapTerms? terms;
  final SwapTerms? proposedTerms;
  final SwapConfirmationState confirmationState;

  /// An open dispute freezes the exchange (A48).
  final bool caseHold;

  /// The dispute behind [caseHold]; null on older servers.
  final String? openCaseId;

  /// What the counterpart gave the viewer, and what the viewer gave.
  final SwapRating? receivedRating;
  final SwapRating? givenRating;
  final Set<SwapAction> allowedActions;
  final List<SwapTerms> termsHistory;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  /// The originating request id. The backend includes it only in the
  /// requester's own view of the exchange; helper views never carry it.
  final String? postId;

  const SwapSnapshot({
    required this.id,
    required this.title,
    required this.status,
    required this.version,
    required this.myRole,
    required this.terms,
    required this.proposedTerms,
    required this.confirmationState,
    required this.caseHold,
    required this.allowedActions,
    required this.termsHistory,
    this.createdAt,
    this.updatedAt,
    this.postId,
    this.assistanceType,
    this.openCaseId,
    this.receivedRating,
    this.givenRating,
  });

  String get displayTitle =>
      (title == null || title!.trim().isEmpty) ? 'تبادل مجتمعي' : title!.trim();

  String? get counterpartAlias =>
      myRole == SwapRole.requester ? 'helper' : 'requester';

  SwapRole? get counterpartRole =>
      myRole == SwapRole.requester ? SwapRole.helper : SwapRole.requester;

  bool get hasPendingProposal {
    final proposal = proposedTerms;
    if (proposal == null) return false;
    final accepted = terms;
    return accepted == null || proposal.version > accepted.version;
  }

  /// Only a loan has a step between the handover and completion. The server
  /// decides; the terms cover snapshots where it is the other side's turn.
  bool get needsReturn =>
      (terms ?? proposedTerms)?.returnRequired == true ||
      allowedActions.contains(SwapAction.fulfillment);

  bool can(SwapAction action) =>
      allowedActions.contains(action) &&
      !(caseHold && _frozenActions.contains(action));

  /// Never offered during a dispute, even if an older server still lists them.
  static const _frozenActions = {
    SwapAction.accept,
    SwapAction.decline,
    SwapAction.proposeTerms,
    SwapAction.withdraw,
    SwapAction.acknowledgeTerms,
    SwapAction.handover,
    SwapAction.fulfillment,
    SwapAction.cancel,
  };

  /// One-sided confirmation of the current stage, phrased for the viewer:
  /// they confirmed and wait for the counterpart, or the reverse. Null when
  /// neither or both sides confirmed, or outside the handover/return
  /// stages.
  String? get partialConfirmationLabel {
    if (caseHold) return null;
    final me = myRole.wire;
    final other = counterpartAlias ?? '';
    final c = confirmationState;
    if (status == SwapStatus.accepted) {
      final mine = c.handoverBy(me);
      final theirs = c.handoverBy(other);
      if (mine && !theirs) return 'أكّدتَ التسليم — بانتظار تأكيد الطرف الآخر';
      if (theirs && !mine) return 'أكّد الطرف الآخر التسليم — بانتظار تأكيدك';
    } else if (status == SwapStatus.active) {
      final mine = c.fulfillmentBy(me);
      final theirs = c.fulfillmentBy(other);
      if (mine && !theirs) return 'أكّدتَ الإرجاع — بانتظار تأكيد الطرف الآخر';
      if (theirs && !mine) return 'أكّد الطرف الآخر الإرجاع — بانتظار تأكيدك';
    }
    return null;
  }

  /// True when the viewer is the side that already confirmed the current
  /// stage and is waiting on the counterpart.
  bool get awaitingCounterpartConfirmation {
    final me = myRole.wire;
    final other = counterpartAlias ?? '';
    final c = confirmationState;
    if (status == SwapStatus.accepted) {
      return c.handoverBy(me) && !c.handoverBy(other);
    }
    if (status == SwapStatus.active) {
      return c.fulfillmentBy(me) && !c.fulfillmentBy(other);
    }
    return false;
  }

  bool get hasAnyDisclosureAction =>
      can(SwapAction.disclose) ||
      can(SwapAction.grantConsent) ||
      can(SwapAction.revokeConsent) ||
      can(SwapAction.readCounterpartDisclosures);

  static SwapSnapshot? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final id = raw['id'];
    if (id is! String || id.isEmpty) return null;
    final status = SwapStatus.fromWire(raw['status'] as String?);
    final role = SwapRole.fromWire(raw['myRole'] as String?);
    final version = raw['version'];
    if (status == null || role == null || version is! num) return null;

    final rawActions = raw['allowedActions'];
    final actions = <SwapAction>{};
    if (rawActions is List) {
      for (final value in rawActions.whereType<String>()) {
        final action = SwapAction.fromWire(value);
        if (action != null) actions.add(action);
      }
    }

    final rawHistory = raw['termsHistory'];
    final rawRatings = raw['ratings'];
    final ratings = rawRatings is Map<String, dynamic>
        ? rawRatings
        : const <String, dynamic>{};
    final openCaseId = raw['openCaseId'];
    final rawPostId = raw['postId'];
    return SwapSnapshot(
      id: id,
      title: raw['title'] as String?,
      assistanceType: raw['assistanceType'] is String
          ? AssistanceKind.fromWire(raw['assistanceType'] as String)
          : null,
      status: status,
      version: version.toInt(),
      myRole: role,
      terms: SwapTerms.fromJson(raw['terms']),
      proposedTerms: SwapTerms.fromJson(raw['proposedTerms']),
      confirmationState:
          SwapConfirmationState.fromJson(raw['confirmationState']),
      caseHold: raw['caseHold'] == true,
      openCaseId:
          openCaseId is String && openCaseId.isNotEmpty ? openCaseId : null,
      receivedRating: SwapRating.fromJson(ratings['received']),
      givenRating: SwapRating.fromJson(ratings['given']),
      allowedActions: actions,
      termsHistory: rawHistory is List
          ? rawHistory
              .map(SwapTerms.fromJson)
              .whereType<SwapTerms>()
              .toList(growable: false)
          : const [],
      createdAt: _parseDate(raw['createdAt']),
      updatedAt: _parseDate(raw['updatedAt']),
      // Defensive: only the requester may ever hold the request id.
      postId: role == SwapRole.requester &&
              rawPostId is String &&
              rawPostId.isNotEmpty
          ? rawPostId
          : null,
    );
  }
}

class MySwaps {
  final List<SwapSnapshot> asRequester;
  final List<SwapSnapshot> asHelper;

  const MySwaps({required this.asRequester, required this.asHelper});

  int get total => asRequester.length + asHelper.length;
}

class DisclosureIdentity {
  final String? name;
  final String? avatar;

  const DisclosureIdentity({this.name, this.avatar});
}

/// Transient, screen-scoped counterpart disclosure data. It is never written to
/// storage and is discarded when the exchange screen closes.
class CounterpartDisclosures {
  final DisclosureIdentity? identity;
  final String? phone;
  final String? meetingPoint;

  const CounterpartDisclosures({
    this.identity,
    this.phone,
    this.meetingPoint,
  });

  bool get hasAny =>
      identity != null || phone != null || meetingPoint != null;

  static CounterpartDisclosures fromJson(Map<String, dynamic> raw) {
    DisclosureIdentity? identity;
    final identityRaw = raw['IDENTITY'];
    if (identityRaw is Map<String, dynamic>) {
      final name = identityRaw['name'];
      final avatar = identityRaw['avatar'];
      identity = DisclosureIdentity(
        name: name is String && name.trim().isNotEmpty ? name.trim() : null,
        avatar: avatar is String && avatar.trim().isNotEmpty
            ? avatar.trim()
            : null,
      );
    }
    final phoneRaw = raw['PHONE'];
    String? phone;
    if (phoneRaw is Map<String, dynamic>) {
      final value = phoneRaw['phone'];
      if (value is String && value.trim().isNotEmpty) phone = value.trim();
    }
    final meetingRaw = raw['MEETING_POINT'];
    String? meetingPoint;
    if (meetingRaw is Map<String, dynamic>) {
      final value = meetingRaw['meetingPoint'];
      if (value is String && value.trim().isNotEmpty) {
        meetingPoint = value.trim();
      } else if (value != null) {
        meetingPoint = jsonEncode(value);
      }
    }
    return CounterpartDisclosures(
      identity: identity,
      phone: phone,
      meetingPoint: meetingPoint,
    );
  }
}

/// What the signed-in participant is CURRENTLY sharing with the counterpart
/// on one exchange (their own effective consent grants), per scope. Only the
/// owner's own data; used for the 'تمت المشاركة ✓' state of each card.
class OwnDisclosures {
  /// Shared scopes; the value is a short display summary when the server
  /// returns one (the meeting point text), otherwise null.
  final Map<DisclosureScope, String?> shared;

  const OwnDisclosures(this.shared);

  static const empty = OwnDisclosures({});

  bool isShared(DisclosureScope scope) => shared.containsKey(scope);

  OwnDisclosures withScope(DisclosureScope scope, [String? summary]) =>
      OwnDisclosures({...shared, scope: summary ?? shared[scope]});

  OwnDisclosures withoutScope(DisclosureScope scope) =>
      OwnDisclosures({...shared}..remove(scope));

  static OwnDisclosures fromJson(Map<String, dynamic> raw) {
    final shared = <DisclosureScope, String?>{};
    raw.forEach((key, value) {
      final scope = DisclosureScope.fromWire(key);
      if (scope == null || value is! Map) return;
      String? summary;
      final inner = value['value'];
      if (scope == DisclosureScope.meetingPoint && inner is Map) {
        final point = inner['meetingPoint'];
        if (point is String && point.trim().isNotEmpty) summary = point.trim();
      }
      shared[scope] = summary;
    });
    return OwnDisclosures(shared);
  }
}

class DisclosureSnapshotResult {
  final String snapshotId;
  final int version;

  const DisclosureSnapshotResult({
    required this.snapshotId,
    required this.version,
  });
}

enum DisputePhase {
  open('OPEN', 'مفتوح'),
  underReview('UNDER_REVIEW', 'قيد المراجعة'),
  decisionProvisional('DECISION_PROVISIONAL', 'قرار مبدئي'),
  appealReview('APPEAL_REVIEW', 'مراجعة الاستئناف'),
  closed('CLOSED', 'مغلق');

  final String code;
  final String label;

  const DisputePhase(this.code, this.label);

  static DisputePhase? fromWire(String? value) {
    for (final phase in DisputePhase.values) {
      if (phase.code == value) return phase;
    }
    return null;
  }
}

enum DisputeOutcome {
  resume('RESUME', 'استئناف التبادل'),
  settlement('SETTLEMENT', 'تسوية'),
  escalate('ESCALATE', 'تصعيد'),
  closeUnfulfilled('CLOSE_UNFULFILLED', 'إغلاق دون إتمام');

  final String code;
  final String label;

  const DisputeOutcome(this.code, this.label);

  static DisputeOutcome? fromWire(String? value) {
    for (final outcome in DisputeOutcome.values) {
      if (outcome.code == value) return outcome;
    }
    return null;
  }
}

class DisputeNotice {
  final String? partyId;
  final String? transport;
  final DateTime? notifiedAt;
  final DateTime? deadlineAt;

  const DisputeNotice({
    this.partyId,
    this.transport,
    this.notifiedAt,
    this.deadlineAt,
  });

  static DisputeNotice? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    return DisputeNotice(
      partyId: raw['partyId'] as String?,
      transport: raw['transport'] as String?,
      notifiedAt: _parseDate(raw['notifiedAt']),
      deadlineAt: _parseDate(raw['deadlineAt']),
    );
  }
}

class DisputeDecision {
  final String id;
  final int version;
  final String reason;
  final DisputeOutcome? outcome;
  final DateTime? decidedAt;
  final List<DisputeNotice> notices;

  const DisputeDecision({
    required this.id,
    required this.version,
    required this.reason,
    required this.outcome,
    this.decidedAt,
    this.notices = const [],
  });

  DisputeNotice? noticeFor(String userId) {
    for (final notice in notices) {
      if (notice.partyId == userId) return notice;
    }
    return null;
  }

  static DisputeDecision? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final id = raw['id'];
    final version = raw['version'];
    if (id is! String || id.isEmpty || version is! num) return null;
    final rawNotices = raw['notices'];
    return DisputeDecision(
      id: id,
      version: version.toInt(),
      reason: raw['reason'] as String? ?? '',
      outcome: DisputeOutcome.fromWire(raw['outcome'] as String?),
      decidedAt: _parseDate(raw['decidedAt']),
      notices: rawNotices is List
          ? rawNotices
              .map(DisputeNotice.fromJson)
              .whereType<DisputeNotice>()
              .toList(growable: false)
          : const [],
    );
  }
}

class DisputeSubmission {
  final String id;
  final String authorId;
  final String source;
  final String visibility;
  final String? redactedSummary;
  final String? statementReference;
  final DateTime? submittedAt;

  const DisputeSubmission({
    required this.id,
    required this.authorId,
    required this.source,
    required this.visibility,
    this.redactedSummary,
    this.statementReference,
    this.submittedAt,
  });

  bool isMine(String userId) => authorId == userId;

  static DisputeSubmission? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final id = raw['id'];
    if (id is! String || id.isEmpty) return null;
    return DisputeSubmission(
      id: id,
      authorId: raw['authorId'] as String? ?? '',
      source: raw['source'] as String? ?? 'SELF',
      visibility: raw['visibility'] as String? ?? 'SHARED',
      redactedSummary: raw['redactedSummary'] as String?,
      statementReference: raw['statementReference'] as String?,
      submittedAt: _parseDate(raw['submittedAt'] ?? raw['recordedAt']),
    );
  }
}

class DisputeEvidence {
  final String id;
  final String variant;
  final String visibility;
  final DateTime? submittedAt;
  final String? storedObjectId;

  const DisputeEvidence({
    required this.id,
    required this.variant,
    required this.visibility,
    this.submittedAt,
    this.storedObjectId,
  });

  static DisputeEvidence? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final id = raw['id'];
    if (id is! String || id.isEmpty) return null;
    final stored = raw['storedObject'];
    return DisputeEvidence(
      id: id,
      variant: raw['variant'] as String? ?? 'ORIGINAL',
      visibility: raw['visibility'] as String? ?? 'SHARED',
      submittedAt: _parseDate(raw['submittedAt']),
      storedObjectId:
          stored is Map<String, dynamic> ? stored['id'] as String? : null,
    );
  }
}

class DisputeCase {
  final String id;
  final String? swapId;
  final DisputePhase? phase;
  final bool held;
  final int version;
  final DateTime? openedAt;
  final DateTime? finalClosedAt;
  final DisputeOutcome? finalOutcome;
  final List<DisputeSubmission> submissions;
  final List<DisputeDecision> decisions;
  final List<DisputeEvidence> evidence;

  const DisputeCase({
    required this.id,
    this.swapId,
    this.phase,
    this.held = false,
    this.version = 1,
    this.openedAt,
    this.finalClosedAt,
    this.finalOutcome,
    this.submissions = const [],
    this.decisions = const [],
    this.evidence = const [],
  });

  bool get isClosed => phase == DisputePhase.closed;

  DisputeDecision? get latestDecision =>
      decisions.isEmpty ? null : decisions.first;

  /// A party may appeal once the latest decision has a notice addressed to
  /// them and the recorded deadline has not passed. The server re-checks this.
  DisputeNotice? appealNoticeFor(String userId) {
    if (isClosed) return null;
    final decision = latestDecision;
    if (decision == null) return null;
    final notice = decision.noticeFor(userId);
    if (notice == null || notice.deadlineAt == null) return null;
    if (DateTime.now().isAfter(notice.deadlineAt!)) return null;
    return notice;
  }

  static DisputeCase? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final id = raw['id'];
    if (id is! String || id.isEmpty) return null;
    List<T> parseList<T>(Object? value, T? Function(Object?) parser) {
      if (value is! List) return const [];
      return value
          .map(parser)
          .whereType<T>()
          .toList(growable: false);
    }

    final version = raw['version'];
    return DisputeCase(
      id: id,
      swapId: raw['swapId'] as String?,
      phase: DisputePhase.fromWire(raw['phase'] as String?),
      held: raw['held'] == true,
      version: version is num ? version.toInt() : 1,
      openedAt: _parseDate(raw['openedAt']),
      finalClosedAt: _parseDate(raw['finalClosedAt']),
      finalOutcome: DisputeOutcome.fromWire(raw['finalOutcome'] as String?),
      submissions: parseList(raw['submissions'], DisputeSubmission.fromJson),
      decisions: parseList(raw['decisions'], DisputeDecision.fromJson),
      evidence: parseList(raw['evidence'], DisputeEvidence.fromJson),
    );
  }
}

DateTime? _parseDate(Object? raw) {
  if (raw == null) return null;
  if (raw is String) return DateTime.tryParse(raw);
  return null;
}
