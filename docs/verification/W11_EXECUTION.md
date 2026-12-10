# W11 Mobile Execution Evidence

- Date: 2026-12-06
- Worktree: `C:\Users\bassam\haretna-w11-mobile`
- Branch: `pilot/w11-mobile`
- Base and current HEAD: `d59dd235fd3d6b9cf0db8c550ebd9eeb0814e5e0`
- Scope: `haretna_mobile/lib` and `haretna_mobile/test` only
- Candidate state: staged and frozen, not committed, not merged, not pushed, not deployed
- Implementation model: `opencode/deepseek-v4.1-flash-free` (active free model; no subagents, no paid providers)
- Read-only Judge model: `opencode/deepseek-v4.1-flash-free` (same active free model; no subagents, no paid providers)

## Environment

```text
Flutter 3.47.5 • channel stable
Framework revision 6a19cca564 (2026-09-17)
Engine hash ab598368592da0064197e2bc15c7f5b0a2c6bb1f (revision af7e796e16)
Tools • Dart 3.13.4 • DevTools 2.60.0
```

Flutter was invoked directly:

```powershell
$env:PATH = "C:\flutter\bin;$env:PATH"
& 'C:\flutter\bin\flutter.bat' <command>
```

## Implementation Evidence

### Secure bearer sessions

- Every API client sends `X-Client-Class: mobile`.
- Access token, rotating refresh token, session id, cached owner, and the
  swap-to-post reopen map live only in `flutter_secure_storage`.
- Concurrent 401s share one refresh request. A rotated credential pair is
  persisted before any waiting request retries.
- A network failure during refresh does not clear the session. A real 401/403
  rejection does clear secure storage and emits a session-expired event.
- Logout, expired/rejected session, and account adoption clear the session
  values, cached owner, and swap-to-post mapping. A session epoch invalidates
  scoped controllers after account/session changes.
- No mock login, quick login, seeded credentials, or plaintext token cache is
  present.

### REQUEST-only requests

- Browse requests send `type=REQUEST`.
- Create requests always send `type: REQUEST`.
- The structured anonymous payload contains only `isAnonymous`, `urgent`, a
  canonical `neighborhoodId`, controlled `anonymousCategoryCode`,
  `anonymousNeedCode`, and `anonymousQuantity` in `1..100`.
- Anonymous creation sends no title, description, category, tags, photos,
  coordinates, latitude/longitude, or free text.
- No location plugin, Android location permission, map tiles, GPS reads, or
  fabricated pins are present. Geography is a canonical-neighborhood selector
  plus four server-provided distance bands, including an unknown state.

### Typed exchange contract

- Exchange status, `version`, `myRole`, `terms`, `proposedTerms`,
  `confirmationState`, `caseHold`, and `allowedActions` are parsed from the
  server response.
- The UI exposes only actions present in server `allowedActions`.
- A 409 conflict refetches the exchange instead of mutating locally.
- There is no direct status mutation, no `PATCH /swaps/:id/status`, and no
  receipt-to-COMPLETED shortcut. Handover and fulfillment remain bilateral.

### Privacy-aware behavior

- `IDENTITY`, `PHONE`, and snapshot-only `MEETING_POINT` disclosures are
  independent explicit actions.
- Counterpart disclosure data is transient, screen-scoped, and never written
  to storage or an offline cache.
- Reminder text is display-only and performs no state mutation or notification
  send.
- Chat is explicitly marked as coming later; no simulated messages, presence,
  delivery claims, or fabricated conversation are shown.
- Ratings are submitted with the completed `swapId`; the server remains the
  authority for verified-COMPLETED eligibility.
- Notifications are real server records. Only participant deep links for
  exchanges, disputes, and the account route are accepted. Web-only initiative
  and admin links are rejected.
- Participant dispute and appeal views show statements, evidence, decisions,
  and notices without exposing mobile moderation or admin actions.
- Mobile has no admin, staff, committee-moderation, user-management, or
  initiative-moderation routes or controls.

## Verification Commands and Results

Executed from `C:\Users\bassam\haretna-w11-mobile\haretna_mobile` unless noted.

| Command | Result |
| --- | --- |
| `flutter pub get` | exit `0`; dependencies resolved |
| `flutter analyze` | exit `0`; `No issues found! (ran in 7.2s)` |
| `flutter test` | exit `0`; `+33: All tests passed!` (33 passed, 0 failed) |
| `flutter build apk --debug --target-platform android-x64` | exit `0`; x86_64 debug APK produced |
| `git diff --check` | exit `0`; no whitespace errors |
| `git status --short backend frontend` | empty |
| `docker ps -a --filter "name=haretna-w00-"` | no `haretna-w00-*` containers |

Successful APK:

```text
Path:   C:\Users\bassam\haretna-w11-mobile\haretna_mobile\build\app\outputs\flutter-apk\app-debug.apk
Bytes:  425021087
SHA256: D45673FDE4083FA869C80FB0001869CFD9A8DAC121A066562D2C5CA7A58D069C
ABI:    lib/x86_64/libflutter.so only
```

Build caveat: the default universal/ARM debug build was attempted, but the
`arm64_v8a_debug` and `armeabi_v7a_debug` engine AAR downloads (180,591,438
bytes each) stalled against `storage.googleapis.com`. The stalled process was
terminated and the last default-build attempt exited `255`. The successful APK
is therefore an `android-x64` debug build, not a universal or ARM build.

Web fallback is unavailable for this project:

```text
flutter build web -> exit 1
This project is not configured for the web.
To configure this project for the web, run flutter create . --platforms web
```

No real-device or real-backend integration flow was executed. Verification is
limited to static checks, unit/widget tests, and the x86_64 debug build above.

### Static privacy/surface checks

Checked `haretna_mobile/lib` and `haretna_mobile/pubspec.yaml`:

```text
geolocator / google_maps / flutter_map / permission_handler /
shared_preferences / /admin / /staff / /initiatives / quick login /
mock login: 0 hits
```

Checked `haretna_mobile/lib`:

```text
PATCH /swaps status mutation, direct status mutation,
receipt-to-COMPLETED shortcut, fabricated reputation, or sample data: 0 hits
```

## Stage and Immutability Evidence

- Staged files: `92`
- All staged changes are under `haretna_mobile/lib` or `haretna_mobile/test`.
- Files outside the mobile candidate scope: `0`
- `backend/`, `backend/prisma/`, and `frontend/` diff: empty
- Generated Android/build files staged: `0`
- `docs/PILOT_*.md`, `docs/agents/`, and this evidence record remain unstaged.
- No commit, merge, push, or deployment was performed.
- HEAD remains the base commit.

## Frozen Candidate

```text
Path:   C:\Users\bassam\haretna-frozen\w11-20261206-205826\candidate.diff
Bytes:  760835
SHA256: 93831FBDD9472C147B3BFED183CE4E5B9D12A5B0C5A63A727E514E291D588A3C
```

The staged diff was rerendered after the freeze. Current staged SHA256 equals the
frozen SHA256, `MATCH=True`. No source or test file changed after the freeze.

## Read-Only Judge Verdict

Final Verdict: PASS (Yes/Merge)

Read-only Judge review
Judge model: opencode/deepseek-v4.1-flash-free (active free model; no subagents, no paid providers)
Artifact: C:\Users\bassam\haretna-frozen\w11-20261206-205826\candidate.diff
SHA256: 93831FBDD9472C147B3BFED183CE4E5B9D12A5B0C5A63A727E514E291D588A3C
Staged scope: 92 files, all under haretna_mobile/lib and haretna_mobile/test; BAD_COUNT=0; MATCH=True.

Findings:
- BLOCKER: none.
- MAJOR: none.
- MINOR: none.
- NIT: none.

1. Mobile auth, rotating refresh, secure storage: PASS — X-Client-Class: mobile on both clients; access/refresh/session id, cached owner, and swapId->postId map only in flutter_secure_storage; no SharedPreferences or secret logging; single-flight rotating refresh preserves the session on network failure and clears storage plus emits expiry on refresh 401/403; logout/expiry/account adoption clear user-scoped storage and invalidate providers through sessionEpochProvider; activation is setup-token bound, recovery/setup is supervised, and there is no mock/quick login or role picker; reputation uses ratingAverage/ratingCount/completedHelpCount with distinct phoneVerified and ADMITTED, and no trustPoints/helpsGiven.

2. REQUEST-only, structured anonymity, four-band geography: PASS — browse and create use type REQUEST with no loan/gift selector at creation; anonymous payload carries only controlled category/need codes, quantity 1..100, urgent, and canonical neighborhoodId, with no free text, photos, tags, coordinates, or caller location; neighborhoods come from GET /neighborhoods and distance is SAME_NEIGHBORHOOD/NEARBY/FAR/UNKNOWN; no GPS, location permission, random pin, or Damascus default exists.

3. Typed exchanges, consents, ratings, notifications, disputes: PASS — actions are rendered from server allowedActions with caseHold awareness; 409 triggers refetch; no PATCH /swaps/:id/status, direct status mutation, or receipt->COMPLETED shortcut exists; reopen requires both the server reopen action and the secure swapId->postId mapping; IDENTITY/PHONE/snapshot MEETING_POINT disclosures are independent and counterpart reads are transient/screen-scoped with no offline caching; the return reminder is read-only; chat is honestly marked coming soon; ratings are 1..5 against swapId with server verified-COMPLETED enforcement; notifications are real records and only participant /exchanges, /disputes, and /account deep links route (initiative and admin links rejected); dispute and appeal views are participant-facing with no moderation controls.

4. Web-only boundary and immutability: PASS — no mobile admin/staff/initiative/user-management routes or controls; backend/, backend/prisma/, and frontend/ have zero diff; evidence documents the android-x64 debug APK caveat and the absence of a real-device/real-backend integration run.

Verification evidence (already passed on this staged index; not re-run during Judge review):
- flutter pub get exit 0
- flutter analyze exit 0 (No issues found!)
- flutter test exit 0 (33/33 passed)
- flutter build apk --debug --target-platform android-x64 exit 0; APK 425,021,087 bytes, SHA256 D45673FDE4083FA869C80FB0001869CFD9A8DAC121A066562D2C5CA7A58D069C, contains only lib/x86_64/libflutter.so
- git diff --check exit 0
- 0 backend/frontend status entries; 0 haretna-w00-* containers
- Frozen diff STAGED_SHA256 = FROZEN_SHA256 = 93831FBDD9472C147B3BFED183CE4E5B9D12A5B0C5A63A727E514E291D588A3C; MATCH=True

Caveats (non-blocking, documented): the default universal/ARM debug build was not produced because the arm64_v8a_debug and armeabi_v7a_debug engine AAR downloads stalled (180,591,438 bytes each; last attempt exit 255); web fallback is not configured (flutter build web exit 1); no real-device/real-backend integration flow was executed. The x86_64 debug APK must not be represented as universal or ARM.

No source or test file was modified during this review. The candidate remains staged, frozen, uncommitted, unmerged, unpushed, and undeployed. Awaiting explicit Operator "Yes/Merge".

## Operator Authorization and Integration

- Operator decision: Yes/Merge
- Authorized at: 2026-12-11 00:37:38 +03:00
- W11 commit SHA: 2ddd046e712c5f13519d9b4a4bf9dcc48874217d
- Integrated pilot/w02-w03-auth HEAD SHA: 2ddd046e712c5f13519d9b4a4bf9dcc48874217d
- Merge mode: fast-forward; no push, PR, deploy, or W12 work performed.
- Both evidence documents remain untracked.

## Post-Merge Integration Check

- Integrated pilot/w02-w03-auth HEAD: 2ddd046e712c5f13519d9b4a4bf9dcc48874217d
- flutter pub get: exit 0
- flutter analyze: direct invocation from the Arabic-named root exited 255 because the Flutter analysis server raised FormatException: Unexpected end of input while parsing the non-ASCII workspace path; the same merged tree was mapped through an ASCII subst drive and flutter analyze exited 0 with No issues found! (51.5s).
- flutter test: exit 0; 33/33 passed, 0 failed
- docker: 0 haretna-w00-* containers; haretna-db-1 and haretna-frontend-1 remained Up 2 days and untouched
- haretna_mobile worktree clean; both evidence documents remain untracked
- No push, PR, deploy, or W12 work performed
