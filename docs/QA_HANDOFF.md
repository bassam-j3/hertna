# QA Handoff — Haretna W14 QA / Defense Release

**ملخص:** هذه نسخة اختبار ومناقشة لمشروع "حارتنا"، وليست إطلاقاً للسكان. الانضمام الحقيقي مغلق. الحسابات التجريبية تُسلَّم خارج المستودع. اقرأ قسم "القيود المقصودة" قبل تسجيل أي خطأ.

This is the hand-off for the QA team testing the W14 release. Terminology
(Request, Requester, Helper, Exchange) is defined in [CONTEXT.md](../CONTEXT.md).
Normative behaviour is in [PILOT_SPEC.md](PILOT_SPEC.md).

---

## 1. Environment

| Item | Value |
| --- | --- |
| Web app + API (single origin) | `https://<render-service>.onrender.com` (**placeholder**, the operator sends the real URL) |
| API base | `<origin>/api` |
| Health check | `GET <origin>/api/health` |
| Hosting | One Render web service (free tier, single instance), Neon PostgreSQL, Cloudflare R2 (private buckets, read only through the API). See [ADR-0002](adr/0002-single-origin-render-service.md) and [ADR-0003](adr/0003-private-r2-through-api-fail-closed.md). |
| Data | Demo data from the W14 Arabic demo seed: 116 neighborhoods in Damascus, Homs, Aleppo and Hama plus one disabled one, 12 `OPEN` requests in seven of them (الميدان، المزة، الشعلان، المالكي in Damascus; الحاضر، القصور، النصر in Hama), and two approved initiatives (visible to residents) and one pending (staff only). The six QA user accounts start with **no** exchanges, disputes, ratings or notifications: every exchange you see is one you created. A completed/rated exchange and a dispute with a decision and an appeal exist only between the two lifecycle-demo accounts "تجريبي — وليد" / "تجريبي — هالة" (phones `+96399…`). |

Real resident admission is **CLOSED**. Sign-up is technically open to anyone who
has the address, so share it with testers only. Use the demo accounts or sign up
with an invented name and number, and never enter real personal data.

## 2. Android APK

- Source: the **Pilot CI** workflow on GitHub Actions. Open the run for the
  release commit and download the APK artifact. Use only an APK built by CI for
  the release commit. Do not use locally built or shared copies.
- The release APK is built with an `https://` `API_URL` pointing at the
  Render origin. Release builds refuse non-HTTPS URLs.
- Install it with "install unknown apps" enabled for your file manager. Uninstall
  any older Haretna build first, so that stored sessions do not carry over.

## 3. Test accounts

- Accounts are created by the demo seed, which prints **random passwords
  once**. The operator delivers them to each tester **out of band** (in person
  or through the agreed private channel).
- Credentials are **never** in git, tickets, bug reports, screenshots or group chats.
  If one leaks, tell the operator; they re-seed rather than patch.
- Do not change the phone number or run account recovery on shared demo
  accounts unless the test case asks you to.

| Role | Count | Where it works | What to test |
| --- | --- | --- | --- |
| `user` (مستخدم) | 6 QA: أبو خالد، أم سامر (الميدان)، سامي (المزة)، ليلى (الشعلان)، رنا (الحاضر - حماة)، نور (القصور - حماة) | web + mobile | requests, applying, exchanges, consent, disputes, ratings, notifications |
| `user`, lifecycle demo | 2: تجريبي — وليد، تجريبي — هالة (الميدان) | web + mobile | the seeded rated exchange and dispute/appeal only; not for general QA |
| `committee` (عضو لجنة) | 1, assigned to الميدان | web | moderation of the assigned neighborhood only, initiative curation and review (not of initiatives they created: Super Admin approves those), dispute handling |
| `super_admin` (مدير النظام) | 2 | web | invitations, roles, blocking, appeals, second-reviewer approvals |

Two super_admins exist on purpose: appeals and initiative approval need a
**different** reviewer from the original decision-maker or creator.

## 4. In-scope features and client parity

| Feature | Web | Mobile | Notes |
| --- | --- | --- | --- |
| Login / logout / session list | yes | yes | Web logout: header button on every page, and "حسابي". Web uses cookies + CSRF; mobile uses bearer tokens in secure storage |
| Self-registration (A49) | yes | yes | «إنشاء حساب جديد» on the login screen. The account can browse at once; posting, helping and joining initiatives open after «اعتماد وتوثيق» in the web dashboard tab «طلبات تسجيل الجيران» (committee of that neighborhood, or Super Admin). The app picks the decision up within 30 seconds. No code is sent to the phone |
| Invitation activation, account recovery | yes | yes | Supervised: a staff member issues the challenge |
| Browse requests with distance band | yes | yes | Bands are computed between neighborhood centroids; pick an origin neighborhood or the band shows "unknown". Same neighborhood = "نفس الحي", another within 10 km = "قريب", farther or in another city = "بعيد". The neighborhood list is grouped by city, with a search box |
| Switch neighborhood | yes | yes | Tap the neighborhood pill in the header: Home shows that neighborhood's requests and measures distances from it. «كل الأحياء المفعّلة» returns to every neighborhood, measured from your own. Neighborhoods without requests show an empty list |
| Map | yes | yes | Neighborhood centroids only, never people's locations. The web map is drawn without street tiles because the page CSP allows no external image host |
| Create / edit / archive own request | yes | yes | The requester must pick the type: تبرع / إعارة / خدمة (A46). Edits allowed only while `OPEN` |
| Anonymous request | yes | yes | Same form as a named request, without a photo (A42) |
| Apply as Helper, propose terms | yes | yes | The type comes from the request and is read-only; a return date is asked only for a loan |
| Accept terms, handover x2, return x2 (loans only) | yes | yes | Each participant confirms for themselves. A donation or service completes at the second handover confirmation (A45) |
| Consent disclosure (identity / phone / meeting point) | yes | yes | Separate, one-directional, revocable |
| Rating after completion | yes | yes | Only after `COMPLETED` |
| Disputes, evidence, decision, appeal | yes | yes | Web evidence upload and Arabic phase labels are W14 stage 9 |
| Notifications | yes | yes | |
| Community initiatives | yes | yes | Residents see the same approved initiatives on both. Mobile: list, details, join and leave (A43). Create, review, start, complete and cancel stay on the web |
| Admin / committee dashboard | yes | **no** | Web only by design |
| Support ticket | yes | no | |

## 5. Intentional limitations — do NOT file these as bugs

| Behaviour | Why |
| --- | --- |
| "Delete" on your own request **archives** it, and is refused while applications are pending. Decline them first. | Pilot records are kept for history and obligations. Archive is the deletion path. |
| Your own requests never appear in your Home feed, and a request leaves everyone's Home feed (the requester's too) once terms are accepted. Find your own requests, in every state, under "طلباتي" / profile. | The Home feed shows only `OPEN` requests from other neighbors, i.e. requests you can still apply to. |
| **Helpers can apply to an anonymous request**, but the requester stays anonymous. The helper sees only the request's title, description, and category, and the alias "requester" (in the exchange, notifications, ratings and disputes), never a name, avatar, phone or account. Once it has an application, the request cannot be switched back to a named one. | A41 (supersedes the W04 "no linkage" rule for exchanges): the link exists only on the server. Identity, phone or meeting point reach the helper only if the requester grants that consent (A24). |
| Counterparts appear as **aliases** in every exchange until the owner grants identity, phone or meeting-point consent. Each scope is separate. | Privacy by default (A24). Revoking consent cannot erase what was already seen, and the UI says so. |
| No in-app chat ("coming soon"). | Out of scope. Coordination uses consented phone disclosure. |
| No live GPS, no "near me" from device location. | Only a voluntarily shared meeting-point snapshot. Distance is coarse, between neighborhood centroids. |
| Mobile has no admin screens, and no initiative curation. | Mobile is the regular-user client by design. |
| The first request after idle takes **~30-60 s** (cold start). | Free-tier Render sleeps. It only happens if the keep-alive monitor stops. Report it only if it happens while the monitor is running, or if a request fails outright. |
| A new account can only browse until its neighborhood committee verifies it, and a rejected one stays that way. | Self-registration is open, acting is not (A49). Invited accounts are full accounts at once. |
| No overdue auto-complete or auto-cancel. | Silence never closes an exchange. Reminders only. |
| A session can't be revoked on its own; only "log out all" exists. | Deferred. |
| Only the operator can open the pilot to real residents. | Admission stays CLOSED for this release. |

Also deferred (documented, not bugs): staffing, incident contacts, external
review, and the legacy identity-column drop.

## 6. Reporting bugs

Report each bug with:

1. **Title:** short, client prefix, e.g. `[web] terms accept shows stale version`.
2. **Client and build:** web browser and version, or the APK CI run ID and the
   Android version and model.
3. **Account role** (not the credentials), e.g. "user A as Requester, user B as Helper".
4. **Steps to reproduce**, numbered from login.
5. **Expected vs actual**, quoting the Arabic UI text exactly.
6. **Time (UTC)** and, for API errors, the error code shown (e.g. `SWAP_RESOURCE_UNAVAILABLE`).
7. **Screenshots** with phone numbers, names and tokens blurred.

Severity: **blocker** (data leak, auth bypass, data loss, cannot complete an exchange),
**major** (a feature is broken with no workaround), **minor** (a workaround exists), **cosmetic**.
Report a suspected privacy or security issue privately to the operator first, not in a
shared channel.

Before you file, check §5. If the behaviour is listed there, it is not a bug.

## 7. Known residual risks

| Risk | Detail |
| --- | --- |
| Single instance | The rate limiter and scheduler are in-memory. Correct for one instance; horizontal scaling needs a shared store first. Limits reset on restart. |
| Cold start / sleep | If the keep-alive monitor stops, the first request takes about 30-60 s and scheduled jobs pause until the next wake. Jobs catch up on boot. |
| Shared rate-limit buckets | Testers behind one NAT/office IP share the per-IP login limit (10/min on sensitive auth routes). A burst of failed logins from one network can return `RATE_LIMITED` for a minute. |
| npm advisories | Backend production audit: 3 high in the Prisma toolchain (`prisma`, `@prisma/config`, `effect` ReDoS `GHSA-7589-6fvf-x4pw`). The only fix offered is a breaking downgrade. Backend full audit: 19 moderate dev-only (Jest / `@nestjs/cli` tooling). Frontend: 0. See [SECURITY_AUDIT_REPORT.md](verification/SECURITY_AUDIT_REPORT.md). |
| No external review | The security review so far is internal (W13 red-team suite and model judge). An independent external review is deferred. |
| Free-tier limits | Neon and R2 free-tier quotas; Neon point-in-time history is short. Do not bulk-upload large files. |

Operator procedures: [PILOT_RUNBOOK.md](PILOT_RUNBOOK.md). Release gates:
[REVIEW_CHECKLIST.md](../REVIEW_CHECKLIST.md).
