import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:movieapps/src/core/catalog.dart';

void main() {
  final source = File('assets/catalog/websites.json').readAsStringSync();

  test('bundled catalog has the configured sites once', () {
    final c = Catalog.parse(source);
    expect(c.sites.map((s) => s.name), [
      'SerieDay',
      '037HDD',
      'GoSeries4K',
      'Movie2FreeHD',
      'AnimeRuka',
      'YouTube',
      'YouTube Music',
    ]);
    expect(c.sites.map((s) => s.id).toSet().length, c.sites.length);
    expect(c.sites.every((s) => s.url.scheme == 'https'), isTrue);
    expect(c.sites.map((s) => s.category), [
      'หนัง/ซีรี่ย์',
      'หนัง/ซีรี่ย์',
      'หนัง/ซีรี่ย์',
      'หนัง',
      'อนิเมะ',
      'วิดีโอ',
      'เพลง',
    ]);
  });

  test('configured search URLs encode Thai text and reserved characters', () {
    final c = Catalog.parse(source);
    final site = c.sites.singleWhere((s) => s.id == 'serieday');
    expect(
      buildSearchUri(site, 'รักนะ & 2026').toString(),
      'https://www.seriedays-z.com/search_movie/?keyword=%E0%B8%A3%E0%B8%B1%E0%B8%81%E0%B8%99%E0%B8%B0+%26+2026',
    );
    expect(
      buildSearchUri(
        c.sites.singleWhere((s) => s.id == '037hdd'),
        'a+b',
      ).toString(),
      'https://www.037hddmovie.net/?s=a%2Bb',
    );
    expect(
      buildSearchUri(
        c.sites.singleWhere((s) => s.id == 'goseries4k'),
        'test',
      ).toString(),
      'https://www.goseries4k.com/?s=test',
    );
    expect(
      buildSearchUri(
        c.sites.singleWhere((s) => s.id == 'movie2freehd'),
        'test',
      ).toString(),
      'https://movie2freehd.com/?s=test',
    );
    expect(
      buildSearchUri(
        c.sites.singleWhere((s) => s.id == 'animeruka'),
        'รัก & a+b',
      ).toString(),
      'https://animeruka.com/?s=%E0%B8%A3%E0%B8%B1%E0%B8%81+%26+a%2Bb',
    );
    expect(
      buildSearchUri(
        c.sites.singleWhere((s) => s.id == 'youtube'),
        'เพลง & a+b',
      ).toString(),
      'https://www.youtube.com/results?search_query=%E0%B9%80%E0%B8%9E%E0%B8%A5%E0%B8%87+%26+a%2Bb',
    );
    expect(
      buildSearchUri(
        c.sites.singleWhere((s) => s.id == 'youtube-music'),
        'เพลง & a+b',
      ).toString(),
      'https://music.youtube.com/search?q=%E0%B9%80%E0%B8%9E%E0%B8%A5%E0%B8%87+%26+a%2Bb',
    );
    expect(
      c.sites
          .singleWhere((s) => s.id == 'animeruka')
          .rules
          .single
          .actions
          .single
          .selectors,
      [
        '#box-side-r',
        '#box-side-l',
        '[id^="ad-group-"]',
        '#box-footer-fix',
        '.ar-adgrid',
      ],
    );
  });

  test(
    'rejects http urls, unknown actions and out-of-allowlist rule hosts',
    () {
      expect(
        () => Catalog.parse(
          source.replaceFirst(
            'https://www.seriedays-z.com/',
            'http://www.seriedays-z.com/',
          ),
        ),
        throwsA(isA<CatalogException>()),
      );
      expect(
        () => Catalog.parse(source.replaceFirst('"hide"', '"eval"')),
        throwsA(isA<CatalogException>()),
      );
      final json = jsonDecode(source) as Map<String, dynamic>;
      json['sites'][0]['rules'][0]['hosts'] = ['evil.example'];
      expect(
        () => Catalog.parse(jsonEncode(json)),
        throwsA(isA<CatalogException>()),
      );
    },
  );

  test('navigation policy keeps allowlisted https in-app only', () {
    final c = Catalog.parse(source);
    NavDecision d(String u) => decideNavigation(Uri.parse(u), c);
    expect(d('https://www.037-hdd.com/x'), NavDecision.allowInApp);
    expect(d('http://www.037-hdd.com/x'), NavDecision.openExternal);
    for (final host in [
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
    ]) {
      expect(d('https://$host/watch?v=test'), NavDecision.allowInApp);
    }
    for (final host in [
      'www.037hddmovie.net',
      'www.seriedays-z.com',
      'accounts.google.com',
      'accounts.google.co.th',
      'myaccount.google.com',
      'gds.google.com',
      'accounts.youtube.com',
    ]) {
      expect(d('https://$host/search?q=test'), NavDecision.allowInApp);
      expect(d('http://$host/'), NavDecision.openExternal);
      expect(d('https://$host.evil.example/'), NavDecision.openExternal);
    }
    expect(d('https://ads.example/'), NavDecision.openExternal);
    expect(d('intent://foo'), NavDecision.openExternal);
  });

  test('YouTube account verification and return stay in-app', () {
    final c = Catalog.parse(source);
    final signIn = Uri.https('accounts.google.com', '/ServiceLogin', {
      'continue': 'https://www.youtube.com/signin?next=https%3A%2F%2Fmusic.youtube.com%2F',
      'service': 'youtube',
    });
    final verification = Uri.https(
      'myaccount.google.com',
      '/verification/selfie/precollection',
      {
        'service': 'youtube',
        'next': signIn.toString(),
        'return': signIn.toString(),
      },
    );
    for (final uri in [
      verification,
      Uri.parse('https://gds.google.com/web/landing'),
      signIn,
      Uri.parse('https://accounts.youtube.com/accounts/SetSID'),
      Uri.parse('https://accounts.google.co.th/accounts/SetSID'),
      Uri.parse('https://www.youtube.com/signin'),
      Uri.parse('https://music.youtube.com/'),
    ]) {
      expect(
        decideNavigation(uri, c),
        NavDecision.allowInApp,
        reason: uri.host,
      );
    }
  });

  test('rule script only includes enabled sites', () {
    final c = Catalog.parse(source);
    final s = buildRuleScript(
      'R=__RULES__;',
      c.sites,
      (s) => s.id == 'goseries4k',
    );
    expect(s, contains('goseries4k-hide-ads'));
    final real = buildRuleScript(
      File('assets/runtime/rule_runtime.js').readAsStringSync(),
      c.sites,
      (_) => true,
    );
    expect(real, isNot(contains('__RULES__')));
    expect(c.globalRules.single.hosts, ['*']);
    final g = buildRuleScript(
      'R=__RULES__;',
      c.sites,
      (_) => false,
      globalRules: c.globalRules,
    );
    expect(g, contains('global-adgate-skip'));
    expect(s, isNot(contains('serieday-hide-ads')));
  });
}
