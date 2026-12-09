"""Compile the real worker against a blocking CookieManager, without an emulator."""
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'third_party/flutter_inappwebview_android/android/src/main/java/com/pichillilorenzo/flutter_inappwebview_android/webview/in_app_webview'


class CookieFlushTest(unittest.TestCase):
    def test_page_callbacks_delegate_without_waiting(self):
        for name in ('InAppWebViewClient', 'InAppWebViewClientCompat'):
            source = (SOURCE / f'{name}.java').read_text()
            callback = source.split('public void onPageFinished(', 1)[1].split('\n  @Override', 1)[0]
            self.assertNotIn('CookieManager.getInstance().flush()', callback)
            self.assertIn('CookieFlush.request();', callback)
            self.assertIn('channelDelegate.onLoadStop(url)', callback)

    def test_blocking_flush_is_serial_bounded_and_recovers(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            sources = {
                'android/webkit/CookieManager.java': '''package android.webkit;
public class CookieManager {
  public static final CookieManager INSTANCE = new CookieManager();
  public static volatile Runnable action;
  public static CookieManager getInstance() { return INSTANCE; }
  public void flush() { action.run(); }
}''',
                'android/util/Log.java': '''package android.util;
public class Log {
  public static final java.util.concurrent.CountDownLatch warning = new java.util.concurrent.CountDownLatch(1);
  public static int w(String tag, String message) { warning.countDown(); return 0; }
}''',
                'CookieFlushCheck.java': '''package com.pichillilorenzo.flutter_inappwebview_android.webview.in_app_webview;
import android.webkit.CookieManager;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
public class CookieFlushCheck {
  static void await(CountDownLatch latch) {
    try { if (!latch.await(3, TimeUnit.SECONDS)) throw new AssertionError("Timed out"); }
    catch (InterruptedException e) { throw new AssertionError(e); }
  }
  public static void main(String[] args) throws Exception {
    Thread caller = Thread.currentThread();
    AtomicInteger calls = new AtomicInteger(), active = new AtomicInteger();
    CountDownLatch entered = new CountDownLatch(1), release = new CountDownLatch(1), second = new CountDownLatch(1);
    CookieManager.action = () -> {
      if (Thread.currentThread() == caller) throw new AssertionError("Flush blocked caller");
      if (active.incrementAndGet() != 1) throw new AssertionError("Parallel flushes");
      int n = calls.incrementAndGet();
      if (n == 1) { entered.countDown(); await(release); }
      active.decrementAndGet();
      if (n == 2) second.countDown();
    };
    CookieFlush.request();
    await(entered);
    for (int i = 0; i < 10000; i++) CookieFlush.request();
    if (calls.get() != 1) throw new AssertionError("Caller waited for blocked flush");
    release.countDown();
    await(second);
    // A sentinel runs after queued work: any unbounded backlog is counted before it.
    CountDownLatch failed = new CountDownLatch(1);
    CookieManager.action = () -> { failed.countDown(); throw new IllegalStateException("simulated"); };
    CookieFlush.request();
    await(failed);
    await(android.util.Log.warning);
    if (calls.get() != 2) throw new AssertionError("Burst was not coalesced: " + calls.get());
    CountDownLatch recovered = new CountDownLatch(1);
    CookieManager.action = recovered::countDown;
    CookieFlush.request();
    await(recovered);
  }
}''',
            }
            paths = []
            for name, content in sources.items():
                path = folder / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(content)
                paths.append(str(path))
            subprocess.run(['javac', '-d', directory, *paths, str(SOURCE / 'CookieFlush.java')], check=True, capture_output=True)
            subprocess.run(['java', '-cp', directory, 'com.pichillilorenzo.flutter_inappwebview_android.webview.in_app_webview.CookieFlushCheck'], check=True, capture_output=True, timeout=15)
