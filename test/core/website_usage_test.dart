import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:muan/src/core/catalog.dart';
import 'package:muan/src/core/website_usage.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final catalog = Catalog.parse(
    File('assets/catalog/websites.json').readAsStringSync(),
  );
  late SharedPreferences prefs;
  late DateTime now;
  late WebsiteUsage usage;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    now = DateTime(2026, 12, 9, 12);
    usage = WebsiteUsage(prefs, now: () => now, random: Random(7));
  });

  Map<String, dynamic> stored() =>
      jsonDecode(prefs.getString(WebsiteUsage.storageKey)!)
          as Map<String, dynamic>;
  Future<List<String>> ids([Catalog? source]) async =>
      (await usage.rankedSites(source ?? catalog)).map((s) => s.id).toList();

  test(
    'fresh fallback is unique and survives a new service instance',
    () async {
      final initial = await ids();
      expect(initial, hasLength(3));
      expect(initial.toSet(), hasLength(3));
      usage = WebsiteUsage(prefs, now: () => now, random: Random(99));
      expect(await ids(), initial);
    },
  );

  test('ranks counts, recency, then stable website ID', () async {
    final a = catalog.sites[0];
    final b = catalog.sites[1];
    final c = catalog.sites[2];
    await usage.recordVisit(a);
    await usage.recordVisit(b);
    await usage.recordVisit(c);
    expect(await ids(), [b.id, c.id, a.id]);
    now = now.add(const Duration(minutes: 1));
    await usage.recordVisit(a);
    await usage.recordVisit(b);
    now = now.add(const Duration(minutes: 1));
    await usage.recordVisit(a);
    await usage.recordVisit(c);
    expect(await ids(), [a.id, c.id, b.id]);
  });

  test(
    'keeps the first of 30 calendar days and removes older or future days',
    () async {
      final site = catalog.sites.first;
      now = DateTime(2026, 11, 9, 23, 59);
      await usage.recordVisit(site);
      now = DateTime(2026, 11, 10);
      await usage.recordVisit(site);
      final value = stored();
      value['websiteUsage'][site.id]['dailyVisits']['2026-12-10'] = 1;
      await prefs.setString(WebsiteUsage.storageKey, jsonEncode(value));
      now = DateTime(2026, 12, 9, 23, 59);
      await usage.rankedSites(catalog);
      expect(stored()['websiteUsage'][site.id]['dailyVisits'], {
        '2026-11-10': 1,
      });
      now = DateTime(2026, 12, 10);
      await usage.rankedSites(catalog);
      expect(stored()['websiteUsage'], isEmpty);
    },
  );

  test('retains random fallback when ranked websites take its slots', () async {
    final initial = await ids();
    final first = catalog.sites.firstWhere((s) => s.id == initial.first);
    final other = catalog.sites.firstWhere((s) => !initial.contains(s.id));
    await usage.recordVisit(first);
    now = now.add(const Duration(minutes: 1));
    await usage.recordVisit(other);
    expect(await ids(), [other.id, first.id, initial[1]]);
    expect(stored()['fallbackWebsiteIds'], initial);
    now = now.add(const Duration(days: 30));
    expect(await ids(), initial);
  });

  test(
    'zero, one and two eligible sites never duplicate or overflow',
    () async {
      for (final count in [0, 1, 2]) {
        final subset = Catalog(
          version: 'test',
          sites: catalog.sites.take(count).toList(),
        );
        expect(
          (await ids(subset)).toSet(),
          subset.sites.map((s) => s.id).toSet(),
        );
      }
    },
  );

  test(
    'deleted and disabled sites are removed from ranking and fallback',
    () async {
      await usage.recordVisit(catalog.sites.first);
      final json = jsonDecode(
        File('assets/catalog/websites.json').readAsStringSync(),
      ) as Map<String, dynamic>;
      (json['sites'] as List).removeAt(1);
      json['sites'][0]['enabled'] = false;
      final changed = Catalog.parse(jsonEncode(json));
      final result = await ids(changed);
      expect(result, isNot(contains(catalog.sites[0].id)));
      expect(result, isNot(contains(catalog.sites[1].id)));
      expect(stored()['websiteUsage'], isEmpty);
      await usage.recordVisit(changed.sites.first);
      expect(stored()['websiteUsage'], isEmpty);
    },
  );

  test('concurrent visits are serialized without losing counts', () async {
    await Future.wait(
      List.generate(25, (_) => usage.recordVisit(catalog.sites.first)),
    );
    expect(stored()['websiteUsage'][catalog.sites.first.id]['dailyVisits'], {
      '2026-12-09': 25,
    });
    expect(stored().toString(), isNot(contains('https://')));
  });

  test('reset clears only usage and creates a saved fallback', () async {
    await prefs.setString('browse_history', 'keep history');
    await prefs.setString('saved_pages', 'keep favorites');
    await usage.recordVisit(catalog.sites.first);
    await usage.reset(catalog);
    expect(stored()['websiteUsage'], isEmpty);
    expect(stored()['fallbackWebsiteIds'], hasLength(3));
    expect(prefs.getString('browse_history'), 'keep history');
    expect(prefs.getString('saved_pages'), 'keep favorites');
  });

  test(
    'malformed JSON, wrong types and schema versions recover safely',
    () async {
      for (final value in [
        '{',
        '[]',
        '{"schemaVersion":99}',
        '{"schemaVersion":1,"websiteUsage":[]}',
      ]) {
        await prefs.setString(WebsiteUsage.storageKey, value);
        expect(await ids(), hasLength(3));
      }
      await prefs.setInt(WebsiteUsage.storageKey, 1);
      expect(await ids(), hasLength(3));
    },
  );

  test('one damaged website does not discard valid statistics', () async {
    await usage.recordVisit(catalog.sites.first);
    final value = stored();
    value['websiteUsage'][catalog.sites[1].id] = {'lastVisitedAt': false};
    value['websiteUsage'][catalog.sites.first.id]['dailyVisits']['2026-12-08'] =
        -2;
    await prefs.setString(WebsiteUsage.storageKey, jsonEncode(value));
    expect((await ids()).first, catalog.sites.first.id);
    expect(stored()['websiteUsage'], hasLength(1));
  });
}
