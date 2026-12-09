package com.pichillilorenzo.flutter_inappwebview_android.webview.in_app_webview;

import android.util.Log;
import android.webkit.CookieManager;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

final class CookieFlush {
  private static final ThreadPoolExecutor worker = new ThreadPoolExecutor(
      0, 1, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(1), task -> {
        Thread thread = new Thread(task, "WebViewCookieFlush");
        thread.setDaemon(true);
        return thread;
      }, new ThreadPoolExecutor.DiscardPolicy());

  private CookieFlush() {}

  static void request() {
    // flush() can block on disk; one pending flush covers navigation bursts across all WebViews.
    worker.execute(() -> {
      try {
        CookieManager.getInstance().flush();
      } catch (RuntimeException error) {
        Log.w("WebViewCookieFlush", "Cookie persistence failed; a later navigation will retry");
      }
    });
  }
}
