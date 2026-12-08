import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:movieapps/src/core/ad_blocking.dart';

class _Platform extends InAppWebViewPlatform {
  final views = <_Headless>[];
  @override
  PlatformAssetsPathHandler createPlatformAssetsPathHandler(
    PlatformAssetsPathHandlerCreationParams params,
  ) => _Assets(params);
  @override
  PlatformHeadlessInAppWebView createPlatformHeadlessInAppWebView(
    PlatformHeadlessInAppWebViewCreationParams params,
  ) {
    final view = _Headless(params);
    views.add(view);
    return view;
  }
}

class _Assets extends PlatformAssetsPathHandler {
  _Assets(super.params) : super.implementation();
  @override
  late final PlatformPathHandlerEvents? eventHandler;
  @override
  Map<String, dynamic> toMap() => {'type': type, 'path': path};
  @override
  Map<String, dynamic> toJson() => toMap();
}

class _Headless extends PlatformHeadlessInAppWebView {
  _Headless(super.params) : super.implementation();
  final controller = _Controller();
  final disposed = Completer<void>();
  @override
  PlatformInAppWebViewController get webViewController => controller;
  @override
  Future<void> run() async {
    params.onWebViewCreated?.call(params.controllerFromPlatform!(controller));
  }

  @override
  Future<void> dispose() => disposed.future;
  void message(Map<String, Object> value) => controller.handler!([value]);
}

class _Controller extends PlatformInAppWebViewController {
  _Controller()
    : super.implementation(
        const PlatformInAppWebViewControllerCreationParams(id: 1),
      );
  JavaScriptHandlerCallback? handler;
  @override
  void addJavaScriptHandler({
    required String handlerName,
    required JavaScriptHandlerCallback callback,
  }) {
    handler = callback;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('initialization is shared; retry awaits disposal and ignores stale ready messages', () async {
    final previous = InAppWebViewPlatform.instance;
    final platform = _Platform();
    InAppWebViewPlatform.instance = platform;
    addTearDown(() {
      if (previous != null) InAppWebViewPlatform.instance = previous;
    });
    final engine = AdGuardEngine();
    final first = engine.ensureReady();
    expect(identical(first, engine.ensureReady()), true);
    while (platform.views.isEmpty ||
        platform.views.first.controller.handler == null) {
      await Future<void>.delayed(const Duration(milliseconds: 1));
    }
    final old = platform.views.single;
    old.message({'kind': 'fatal', 'error': 'Test startup failure'});
    expect(await first, false);
    final retry = engine.retry();
    final secondRetry = engine.retry();
    await Future<void>.delayed(Duration.zero);
    expect(platform.views, hasLength(1));
    old.disposed.complete();
    while (platform.views.length < 2 ||
        platform.views.last.controller.handler == null) {
      await Future<void>.delayed(const Duration(milliseconds: 1));
    }
    old.message({'kind': 'ready', 'rules': 999});
    expect(engine.state.value, AdGuardState.loading);
    platform.views.last.message({
      'kind': 'ready',
      'rules': 2,
      'timings': {'loadMs': 5, 'indexMs': 7},
    });
    expect(await retry, true);
    expect(await secondRetry, true);
    expect(engine.rules, 2);
    expect(engine.timings, {'loadMs': 5, 'indexMs': 7});
    expect(await engine.ensureReady(), true);
    expect(platform.views, hasLength(2));
  });
}
