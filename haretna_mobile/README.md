# Haretna Mobile (حارتنا — تطبيق الموبايل)

Flutter client for regular pilot users of Haretna, a neighbourhood mutual-aid
app. It talks to the NestJS backend in `../backend` over `/api` with bearer
sessions (`X-Client-Class: mobile`). Behaviour is defined by
`docs/PILOT_SPEC.md`; terminology by `CONTEXT.md` (Request, Requester, Helper,
Exchange, Terms, Dispute).

## What the app does

Bottom navigation (`StatefulShellRoute.indexedStack`, `lib/features/home/`):

1. **الرئيسية / Home** (`/home`) — request feed with search and categories.
2. **بحث / Search-map** (`/map`) — browse requests by approximate distance
   band. No GPS, no live location, no exact coordinates.
3. **＋ / Add** — opens the structured request sheet. Every request is a
   `REQUEST` (demand); anonymous requests carry only category, need kind and
   quantity.
4. **مبادلاتي / Exchanges** (`/swaps`) — "my requests" (requester) and "what I
   help with" (helper). Exchange detail (`/exchanges/:id`) is driven by the
   server's `allowedActions`: terms, acceptance, handover, fulfillment,
   withdraw/decline/cancel, consent-based disclosures, rating, disputes
   (`/disputes/:id`), and reopening a cancelled request (requester only, using
   the `postId` carried in the requester's own exchange snapshot).
5. **حسابي / Profile** (`/profile`) — profile, avatar, reputation
   (rating average, rating count, completed help count), active sessions.

Notifications (`/notifications`) is a pushed route opened from the app bar,
not a tab.

Authentication is invitation/activation based: login, activation with a setup
token, supervised recovery. There is no open sign-up, no mock login and no
role picker. Tokens and the cached owner profile live only in
`flutter_secure_storage`.

Deliberately **not** in the mobile app:

- Trust Points (removed; reputation is ratings + completed help count).
- Community initiatives, admin, committee moderation and user management —
  these are web-only by design.
- Applying to anonymous requests: the backend refuses exchange linkage for
  them, so the detail screen explains why instead of showing an Apply button.

Typography is **Cairo** (`google_fonts`), RTL Arabic UI.

## Layout

- `lib/core/` — API client (Dio) and auth interceptor, session manager with
  single-flight rotating refresh, secure storage, router, theme and colours.
- `lib/features/<feature>/{data,domain,presentation}/` — `auth`, `home`,
  `map`, `posts`, `swaps`, `notifications`, `profile`.
- `test/` — unit and widget tests with in-memory fakes
  (`test/fakes/fake_repositories.dart`); no network or platform storage.

## Running

Requires the Flutter version pinned in CI (`.github/workflows/ci.yml`,
currently 3.47.5 stable).

```bash
flutter pub get
flutter analyze
flutter test
```

Point the app at a backend with `--dart-define=API_URL=...` (the value
includes the `/api` suffix):

```bash
# Physical device on your LAN (debug builds may use http)
flutter run --dart-define=API_URL=http://192.168.1.100:3000/api

# Staging / production backend
flutter run --dart-define=API_URL=https://api.example.org/api
```

Without `API_URL`, **debug, profile and test builds only** fall back to
`http://10.0.2.2:3000/api` (Android emulator) or `http://localhost:3000/api`
(iOS simulator / other).

**Release builds fail closed:** if `API_URL` is missing or is not an absolute
`https://` URL, the app shows a configuration error screen and never starts
(see `resolveApiBaseUrl` in `lib/core/constants/api_endpoints.dart`).

On Windows, if `flutter analyze` fails with a `FormatException` because the
checkout path contains non-ASCII characters, map the repo to a drive letter
first (e.g. `subst W: <repo>`) and run from `W:\haretna_mobile`.

## Building a signed release APK

Release signing is configured in `android/app/build.gradle.kts`. It reads
either `android/key.properties` (preferred locally) or, when that file is
absent, environment variables. Keystores and `key.properties` are git-ignored
(`android/.gitignore`); keep the keystore **outside** the repository.

1. Create a keystore once (store it and its passwords in a password manager):

   ```bash
   keytool -genkeypair -v -keystore ~/haretna-release.jks \
     -keyalg RSA -keysize 2048 -validity 10000 -alias haretna
   ```

2. Either create `android/key.properties`:

   ```properties
   storeFile=/absolute/path/to/haretna-release.jks
   storePassword=...
   keyAlias=haretna
   keyPassword=...
   ```

   (a relative `storeFile` is resolved against `haretna_mobile/android/`), or
   export `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`,
   `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`.

3. Build:

   ```bash
   flutter build apk --release --dart-define=API_URL=https://api.example.org/api
   ```

   Output: `build/app/outputs/flutter-apk/app-release.apk`.

A partially configured key fails the build. With no release key configured
at all, release builds fall back to the debug key (Gradle prints a warning);
such an APK is for local testing only and must not be distributed.

### CI

The `mobile` job always runs analyze, tests and a debug APK build. It also
builds and uploads a signed release APK (artifact
`haretna-mobile-release-apk`) when all of these repository secrets exist:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 haretna-release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | key alias |
| `ANDROID_KEY_PASSWORD` | key password |
| `MOBILE_API_URL` | backend base URL, must start with `https://` and include `/api` |

When any secret is missing (for example on pull requests from forks) the
release steps are skipped and the job still passes.
