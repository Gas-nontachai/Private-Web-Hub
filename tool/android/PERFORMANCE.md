# TV playback and AdGuard measurements

Use the physical 32-bit TV. Compare the same clip, time range and quality on the
same network. Change one thing per run. Emulator and desktop figures do not
establish TV playback performance.

## Build and inspect

Build a profile APK for 32-bit ARM with temporary WebView inspection enabled:

```sh
flutter build apk --profile --target-platform android-arm --dart-define=TV_PERF=true
```

Install the APK using the existing device workflow. Use the package actually
installed: debug/profile use `com.nonthachai.privatewebhub.tvpreview`; release uses
`com.nonthachai.privatewebhub`. Preview installs alongside release with separate
settings. `TV_PERF` is ignored in release.
Do not measure a debug build as proof of production performance.

Connect through ADB and use Chrome `chrome://inspect/#devices`. Select the
visible website WebView, then select the iframe containing the actual `<video>`.
The private AdGuard host is a different WebView. In Console, paste
`tool/android/playback_probe.js`, then run:

```js
const probe = startPlaybackProbe(document.querySelector('video'), 60000);
// Optional early finish: probe.stop()
```

The probe reports frame-count deltas, video dimensions, time spent waiting,
waiting/stalled events and elapsed time. It samples the selected video only,
removes listeners when done, and never changes playback. `null` frame counts
mean unavailable counters or counters reset. Choose the main video rather than
an ad. Cross-origin frames must be selected in DevTools; the top page cannot
inspect their video elements. A stream/element replacement needs a new run.
Read the codec and decoder information in DevTools' Media panel where available;
this probe does not infer hardware decoding from resolution or ABI.

## CPU and memory

With the app open and playing:

```sh
python3 -m tool.android.measure_tv --package com.nonthachai.privatewebhub.tvpreview --seconds 60 > tv-baseline.jsonl
```

Use `--serial DEVICE` when more than one ADB device is connected. This reads
PSS in KiB for the app and candidate WebView renderer processes every five
seconds, plus CPU samples from `top` restricted to the observed PIDs.
CPU at 100% represents one core; multi-threaded processes can exceed 100%.
This avoids the stale multi-minute window sometimes returned by `dumpsys cpuinfo`.
Renderer candidates can belong to other apps; close unrelated apps and do not
sum them as definitely belonging to Movie.exe. Missing memory data is `null`,
not zero. The capture itself has overhead; use the same capture in both runs.
No URLs, cookies or page bodies are collected by these tools.

## Compare

1. Cold-start with AdGuard enabled. Record Home responsiveness, AdGuard init time
   and first website opening. Profile/debug logs report total init and worker
   `loadMs`/`indexMs`, plus per-document page-rule time. Release stays quiet.
2. Play the same 60-second segment with AdGuard enabled and capture both probes.
3. Disable the AdGuard master switch, stop and reopen the app, then repeat.
   Restart matters: turning the switch off does not unload an already-built engine.
4. Restore AdGuard, restart, and compare current video quality against 720p using
   the website player's own controls, if available. Do not change both variables.
5. After a measured fix, play 15–30 minutes and check remote input, navigation,
   skips, memory growth, renderer exits and playback interruptions.

Interpret fewer dropped frames separately from less buffering. No device result
has yet established that AdGuard causes the reported video stutter.
