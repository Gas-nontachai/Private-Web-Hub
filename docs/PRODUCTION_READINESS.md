# Production readiness — 2026-12-09

Finalized on 2026-12-10. Verification results below are from the 2026-12-09 audit.

What this repo does: Muan opens catalog websites in a Flutter Android/TV WebView,
filters ads, saves browsing data, and supports a paired LAN remote. It also ships
a Chrome extension and GitHub release tooling. This review assumes one user per
device and one active controller per TV, not a multi-user server.

## Must fix before an unrestricted release

1. **The AdGuard dependency trees contain an unresolved High advisory**
   ([Android dependencies](../tool/adguard/package.json),
   [Chrome dependencies](../tool/extension/package.json)).
   - **What this is:** Both trees pin Zod 3.25.76 through overrides.
   - **Problem:** Live `npm audit --omit=dev --json` reports 5 High entries for
     Android and 7 for Chrome, all tracing to the same Zod advisory. These are
     dependency-chain entries, not 12 distinct vulnerabilities. Oversized invalid
     collections can exhaust validation memory; exploitation in Muan was not proven.
   - **Fix:** Use a compatible upstream fix or a reviewed backport, then rebuild
     and retest the bundled assets. Registry metadata checked in this review shows
     even the latest AdGuard TSUrlFilter 6.1.0 and TsWebExtension 7.0.1 still depend
     on Zod 3.24.4. Do not force Zod 4 or the downgrade suggested by npm without
     checking AdGuard API compatibility.
   - **If we skip it:** The affected library remains bundled. This needs an
     explicit release-risk decision; passing unit tests does not clear an advisory.
   - Source: [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).

## Should fix — addressed in this working tree

2. **One damaged saved page could hide or discard healthy pages**
   ([storage](../lib/src/core/browsing_data.dart)).
   - **What this is:** Favorites and Watch Later share one stored JSON list.
   - **Problem:** A malformed row could abort reading the collection. A later
     toggle or removal could write back an incomplete list and lose other pages.
   - **Fix:** Read through one shared parser, skip only malformed rows, and remove
     a page from that one parsed list. Three regression cases failed before the
     fix and now pass: read, toggle, and removal with a corrupt row.
   - **If we skip it:** Valid user bookmarks can disappear or be overwritten.

3. **TV accepted sign-in URLs that its open handler cannot resolve**
   ([validator](../lib/src/core/tv_remote.dart)).
   - **What this is:** The remote opens a URL by finding its website in the catalog.
   - **Problem:** The old validator also accepted Google sign-in hosts, which have
     no corresponding catalog site. The receiver then failed at `firstWhere`.
   - **Fix:** Require HTTPS, no embedded credentials, and an exact catalog host.
     Added sign-in URL regression cases failed before the fix and now pass.
   - **If we skip it:** Sending a sign-in page to TV reaches an invalid handler path.

4. **Generated Chrome compatibility rules were stale for alias hosts**
   ([rules](../tool/extension/compatibility.generated.json),
   [validation action](../.github/actions/validate/action.yml)).
   - **What this is:** AdGuard exceptions prevent double-handling Muan's own hide rules.
   - **Problem:** Committed exceptions lacked the SerieDay and 037HDD alias hosts
     present in the catalog. CI rebuilt those files without requiring a clean diff.
   - **Fix:** Rebuilt the rules and bundled worker. CI now rejects a build that
     changes committed extension outputs. A second local build produced identical hashes.
   - **If we skip it:** A checkout can ship different filtering behavior from its CI build.

5. **Credential removal could claim success after a failed disk write**
   ([native transport](../android/app/src/main/kotlin/com/nonthachai/muan/TvRemote.kt)).
   - **What this is:** Revoking a controller removes its persisted pairing token.
   - **Problem:** The removal path ignored `SharedPreferences.commit()` failure,
     although the save path already checked it. A failed removal could leave the
     old token on disk for the next process start.
   - **Fix:** Check removal success and report the existing channel error on failure.
     Native compilation passed; a real device storage-failure test was not run.
   - **If we skip it:** The UI can report successful revocation when persistence failed.

## Nice to have — addressed

6. **Unused options and duplicate parsing increased maintenance work**
   ([browser](../lib/src/pages/browser_page.dart),
   [engine](../tool/adguard/engine.js),
   [extension worker](../tool/extension/background.js)).
   - **What this is:** Browser back handling exposed an option with no caller;
     the engine accepted an unused argument and the worker imported an unused name.
   - **Problem:** These suggested supported variations that no code used. Saved
     page parsing was also duplicated across three paths.
   - **Fix:** Removed the unused option, argument, and import; merged the storage parser.
   - **If we skip it:** Readers must keep checking code paths that serve no behavior.

7. **Search documentation claimed parallel WebViews**
   ([README](../README.md), [technical guide](TECHNICAL.md)).
   - **What this is:** Search creates the selected website's results view.
   - **Problem:** The docs claimed all configured results loaded in parallel.
   - **Fix:** Describe the actual tab-switching behavior without adding a new feature.
   - **If we skip it:** Release documentation promises behavior the app does not provide.

## Verification and release conditions

Passed after the Dart/JavaScript changes:

- `flutter analyze` — no issues.
- `flutter test` — 69 tests.
- Python tooling tests — 37 tests, including the PiP status checker.
- JavaScript tooling, Android AdGuard, and extension tests — 21 + 8 + 3 tests.
- Shared asset and bundled Android AdGuard checks.
- Repeated Chrome build — identical outputs in this local checkout.
- Packaging the actual extension directory as a release ZIP — validated.
- Android debug APK build, including the final native credential-removal check.
- `git diff --check`.
- Tracked-file credential-pattern scan — no matching private-key blocks, AWS
  access-key IDs, GitHub token patterns, or OpenAI key patterns. This is not a
  Git-history scan or proof that no other credential format exists.

The signed release build was attempted with explicit version 1.2.0 / 1002000 for
validation only. It failed at the intentional signing guard because this machine
has no release keystore path, passwords, or alias configured. No debug signing
fallback was added. GitHub Actions secret availability was not checked, so this
does not establish that CI signing is broken. A signed universal/TV APK and its
certificate still need verification before publication; choose the actual next
release tag rather than reusing this validation version.

PiP after Home works in the prior device test. PiP after selecting another app
from Recent apps remains a known limitation on the tested Xiaomi device; playback
continues. It was explicitly parked, not fixed by this cleanup. See
[the device evidence](../tool/android/PIP.md). No gesture-start PiP workaround,
temporary PiP receiver, or diagnostic callback remains in production code.

Verdict: cleanup and automated checks pass; production sign-off is still pending
the dependency advisory decision and verification of signed release artifacts.

Lean: 14 fewer lines in authored runtime code; 0 dependencies removed. Tests,
documentation, and generated outputs are counted separately.

Not checked: every upstream line in the vendored WebView plugin or bundled
AdGuard libraries, Git history and hosted secrets, signed release APK behavior,
fresh Linux CI execution, Chrome end-to-end UI, and extended real-device TV,
pairing/revocation-under-storage-failure, DRM, and background playback tests.
The review focused on authored entry points, storage, navigation/trust boundaries,
native playback/LAN transport, generators, release/signing configuration, and
existing automated tests. No release, deployment, tag, or push was performed.
