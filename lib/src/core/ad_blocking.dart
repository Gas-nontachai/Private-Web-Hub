import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';

enum AdGuardState { idle, loading, ready, failed }

/// TSUrlFilter runs in a private V8 worker, isolated from UI and website scripts.
class AdGuardEngine {
  static final instance = AdGuardEngine();
  static const _host = 'appassets.androidplatform.net';
  static const _path = '/assets/flutter_assets/assets/adguard/';
  final state = ValueNotifier<AdGuardState>(AdGuardState.idle);
  String? error;
  int rules = 0;
  int blocked = 0;
  Future<bool>? _initializing;
  HeadlessInAppWebView? _view;
  Future<void>? _disposing;
  int _generation = 0;
  int? initializationMs;
  Map<String, num> timings = {};
  final _pending = <int, Completer<dynamic>>{};
  int _sequence = 0;
  Map<String, dynamic> redirects = {};

  Future<bool> ensureReady() => switch (state.value) {
    AdGuardState.ready => Future.value(true),
    AdGuardState.failed => Future.value(false),
    _ => _initializing ??= _start(),
  };

  Future<bool> retry() async {
    if (state.value != AdGuardState.failed) return ensureReady();
    try {
      await _disposing?.timeout(const Duration(seconds: 10));
    } catch (_) {
      return false;
    }
    if (state.value != AdGuardState.failed) return ensureReady();
    _initializing = null;
    state.value = AdGuardState.idle;
    return ensureReady();
  }

  Future<bool> _start() async {
    final generation = ++_generation;
    final watch = Stopwatch()..start();
    error = null;
    timings = {};
    initializationMs = null;
    state.value = AdGuardState.loading;
    final ready = Completer<bool>();
    void fail(String message) {
      if (generation != _generation || state.value == AdGuardState.failed) {
        return;
      }
      initializationMs = watch.elapsedMilliseconds;
      error = message;
      state.value = AdGuardState.failed;
      if (kDebugMode) debugPrint('AdGuard unavailable: $error');
      if (!ready.isCompleted) ready.complete(false);
      for (final item in _pending.values) {
        if (!item.isCompleted) item.complete(null);
      }
      _pending.clear();
      final view = _view;
      _view = null;
      _disposing = (view?.dispose() ?? Future<void>.value()).catchError(
        (Object _) {},
      );
    }

    try {
      redirects = jsonDecode(
        await rootBundle.loadString('assets/adguard/redirects.json'),
      ) as Map<String, dynamic>;
      _view = HeadlessInAppWebView(
        initialUrlRequest: URLRequest(
          url: WebUri('https://$_host${_path}host.html'),
        ),
        initialSettings: InAppWebViewSettings(
          javaScriptEnabled: true,
          cacheMode: CacheMode.LOAD_NO_CACHE,
          useOnRenderProcessGone: true,
          webViewAssetLoader: WebViewAssetLoader(
            pathHandlers: [AssetsPathHandler(path: '/assets/')],
          ),
          useShouldInterceptRequest: true,
          useShouldOverrideUrlLoading: true,
          mixedContentMode: MixedContentMode.MIXED_CONTENT_NEVER_ALLOW,
          allowFileAccess: false,
          allowContentAccess: false,
          javaScriptCanOpenWindowsAutomatically: false,
          supportMultipleWindows: false,
        ),
        onWebViewCreated: (controller) {
          controller.addJavaScriptHandler(
            handlerName: 'mvAdguardEngine',
            callback: (args) {
              if (generation != _generation ||
                  state.value == AdGuardState.failed ||
                  args.isEmpty ||
                  args[0] is! Map) {
                return null;
              }
              final message = args[0] as Map;
              switch (message['kind']) {
                case 'ready':
                  rules = (message['rules'] as num).toInt();
                  initializationMs = watch.elapsedMilliseconds;
                  final measured = message['timings'];
                  if (measured is Map) {
                    timings = {
                      for (final entry in measured.entries)
                        if (entry.key is String && entry.value is num)
                          entry.key as String: entry.value as num,
                    };
                  }
                  if (!kReleaseMode) {
                    debugPrint('AdGuard init: ${initializationMs}ms $timings');
                  }
                  state.value = AdGuardState.ready;
                  if (kDebugMode) debugPrint('AdGuard ready: $rules rules');
                  if (!ready.isCompleted) ready.complete(true);
                case 'fatal':
                  fail(message['error'].toString());
                case 'result':
                  _pending.remove(message['id'])?.complete(message['result']);
              }
              return null;
            },
          );
        },
        shouldInterceptRequest: (_, request) async =>
            request.url.host == _host && request.url.path.startsWith(_path)
            ? null
            : WebResourceResponse(
                statusCode: 204,
                reasonPhrase: 'No Content',
                data: Uint8List(0),
              ),
        shouldOverrideUrlLoading: (_, action) async =>
            action.request.url?.host == _host
            ? NavigationActionPolicy.ALLOW
            : NavigationActionPolicy.CANCEL,
        onRenderProcessGone: (_, _) =>
            fail('Filter renderer stopped; reopen the app to retry'),
        onReceivedError: (_, request, failure) {
          if (request.isForMainFrame == true) fail(failure.description);
        },
        onPermissionRequest: (_, request) async => PermissionResponse(
          resources: request.resources,
          action: PermissionResponseAction.DENY,
        ),
      );
      return await (() async {
        await _view!.run();
        return ready.future;
      })().timeout(const Duration(seconds: 120));
    } catch (e) {
      fail(e.toString());
      return false;
    }
  }

  Future<Map<String, dynamic>?> _call(
    String method,
    Map<String, Object?> context,
  ) async {
    if (state.value != AdGuardState.ready) return null;
    final id = ++_sequence;
    final result = Completer<dynamic>();
    _pending[id] = result;
    try {
      await _view!.webViewController!.evaluateJavascript(
        source:
            'window.mvAdguardWorker.postMessage(${jsonEncode({'id': id, 'method': method, 'context': context})})',
      );
      final value = await result.future.timeout(const Duration(seconds: 3));
      return value is Map ? value.cast<String, dynamic>() : null;
    } catch (_) {
      return null;
    } finally {
      _pending.remove(id);
    }
  }

  Future<Map<String, dynamic>?> evaluateRequest(
    Map<String, Object?> context,
  ) async {
    final result = await _call('evaluateRequest', context);
    if (result?['block'] == true) blocked++;
    return result;
  }

  Future<Map<String, dynamic>?> getPageRules(
    Map<String, Object?> context,
  ) async {
    final watch = Stopwatch()..start();
    final result = await _call('getPageRules', context);
    if (!kReleaseMode) {
      debugPrint('AdGuard page rules: ${watch.elapsedMilliseconds}ms');
    }
    return result;
  }
}

/// Android WebView exposes headers, not Chromium's resource type enum.
String adGuardResourceType(
  Map<String, String>? headers, {
  bool mainFrame = false,
}) {
  if (mainFrame) return 'Document';
  final normalized = {
    for (final entry in (headers ?? <String, String>{}).entries)
      entry.key.toLowerCase(): entry.value.toLowerCase(),
  };
  return switch (normalized['sec-fetch-dest']) {
    'iframe' || 'frame' => 'SubDocument',
    'script' || 'worker' || 'sharedworker' || 'serviceworker' => 'Script',
    'style' => 'Stylesheet',
    'image' => 'Image',
    'font' => 'Font',
    'audio' || 'video' || 'track' => 'Media',
    'object' || 'embed' => 'Object',
    'empty' =>
      normalized['x-requested-with'] == 'xmlhttprequest'
          ? 'XmlHttpRequest'
          : 'Other',
    _ => 'Other', // shortcut: WebView omits request type, refine only with reliable metadata.
  };
}
