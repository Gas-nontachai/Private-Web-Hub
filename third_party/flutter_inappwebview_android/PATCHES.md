# Local Android cookie persistence patch

Based on pub.dev flutter_inappwebview_android 1.1.3 (upstream LICENSE retained).
Only the runtime package is vendored; upstream example and tests are omitted.

Both WebView clients dispatch their page-finished cookie flush to CookieFlush.
Five ANRs captured on POCO F5 / Android 15 with Movie.exe 1.1.10 had the main
thread blocked in CookieManagerAdapter.flush from onPageFinished.

The process-wide worker serializes persistence with at most one pending flush.
Repeated requests while that slot is occupied are coalesced. It holds no WebView
or Activity. The thread expires after 30 idle seconds. Failures log no cookies,
URLs or exception messages; subsequent navigation requests can retry.
The pre-Android-5 CookieSyncManager fallback is unchanged.

Cookie mutation/deletion APIs retain their upstream completion behavior. This
patch only changes automatic page-finished persistence. A sudden process kill
before the background flush completes can lose the latest cookie changes.

Run `python3 -m unittest tool.tests.test_cookie_flush` from the repository root.
Reconcile this patch when updating the upstream plugin; do not edit .pub-cache.

## Validation (2026-12-09)

The callback regression check failed on the unpatched clients, then both checks
passed after the patch (including 10,000 requests during a blocked flush and
recovery after a simulated persistence failure). Flutter tests (42), Python
tool tests (31), Node tool tests (21), analyzer, shared asset checks and enforced
lockfile resolution passed. The ARM64 profile APK built and installed as
com.nonthachai.privatewebhub.tvpreview on the POCO F5.

Device input injection was blocked by INJECT_EVENTS permission. The user chose
to test manually. The 100-action / 15-minute YouTube Music run, login persistence,
background playback and another site's navigation remain unverified; installation
alone does not establish that ANRs are resolved on the device.
