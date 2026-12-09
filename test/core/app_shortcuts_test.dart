import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:muan/src/core/app_shortcuts.dart';
import 'package:muan/src/core/catalog.dart';
import 'package:muan/src/core/tv_remote.dart';
import 'package:muan/src/core/website_usage.dart';
import 'package:quick_actions/quick_actions.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _QuickActions extends QuickActions {
  int initializes = 0;
  int publishes = 0;
  bool fail = false;
  bool failInitialization = false;
  String? launchAction;
  void Function(String)? handler;
  List<ShortcutItem> items = [];

  @override
  Future<void> initialize(void Function(String) handler) async {
    initializes++;
    if (failInitialization) throw StateError('Unavailable');
    this.handler = handler;
    if (launchAction != null) handler(launchAction!);
  }

  @override
  Future<void> setShortcutItems(List<ShortcutItem> items) async {
    publishes++;
    if (fail) throw StateError('Rate limited');
    this.items = items;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final catalog = Catalog.parse(
    File('assets/catalog/websites.json').readAsStringSync(),
  );
  late WebsiteUsage usage;
  late _QuickActions native;
  late AppShortcuts service;
  late List<String> actions;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    usage = WebsiteUsage(await SharedPreferences.getInstance());
    native = _QuickActions();
    actions = [];
    service = AppShortcuts(
      catalog: catalog,
      usage: usage,
      onAction: actions.add,
      enabled: true,
      quickActions: native,
    );
  });
  tearDown(() => service.dispose());

  test(
    'publishes stable IDs and Favorites last; skips identical updates',
    () async {
      await service.initialize();
      expect(native.items, hasLength(4));
      expect(native.items.last.type, 'action:favorites');
      for (final item in native.items.take(3)) {
        expect(
          catalog.sites.any((s) => item.type == 'website:${s.id}'),
          isTrue,
        );
        expect(item.icon, startsWith('shortcut_'));
      }
      await service.refresh();
      service.didChangeAppLifecycleState(AppLifecycleState.resumed);
      await service.refresh();
      expect(native.publishes, 1);
      final last = native.items[2].type;
      await usage.recordVisit(
        catalog.sites.firstWhere((s) => 'website:${s.id}' == last),
      );
      await service.refresh();
      expect(native.items.first.type, last);
      expect(native.publishes, 2);
    },
  );

  test(
    'initial and warm actions are forwarded and ignored after dispose',
    () async {
      native.launchAction = 'website:serieday';
      await service.initialize();
      native.handler!('action:favorites');
      expect(actions, ['website:serieday', 'action:favorites']);
      service.dispose();
      native.handler!('website:spotify');
      expect(actions, hasLength(2));
    },
  );

  test(
    'native failure is contained and publication retries on next trigger',
    () async {
      native.fail = true;
      await service.initialize();
      expect(native.publishes, 1);
      native.fail = false;
      await service.refresh();
      expect(native.publishes, 2);
      await service.refresh();
      expect(native.publishes, 2);
    },
  );

  test(
    'initialization failure does not stop normal usage or publishing',
    () async {
      native.failInitialization = true;
      await service.initialize();
      await usage.recordVisit(catalog.sites.first);
      await service.refresh();
      expect(native.items.first.type, 'website:${catalog.sites.first.id}');
    },
  );

  test('unsupported platforms and TV never initialize or publish', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    TvRemoteLink.instance.isTv = true;
    addTearDown(() {
      debugDefaultTargetPlatformOverride = null;
      TvRemoteLink.instance.isTv = false;
    });
    service.dispose();
    service = AppShortcuts(
      catalog: catalog,
      usage: usage,
      onAction: actions.add,
      enabled: supportsAppShortcuts,
      quickActions: native,
    );
    await service.initialize();
    await service.refresh();
    expect(native.initializes, 0);
    expect(native.publishes, 0);
    TvRemoteLink.instance.isTv = false;
    expect(supportsAppShortcuts, isTrue);
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    expect(supportsAppShortcuts, isFalse);
  });
}
