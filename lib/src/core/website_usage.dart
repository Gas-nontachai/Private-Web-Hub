import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'catalog.dart';

class WebsiteUsage extends ChangeNotifier {
  WebsiteUsage(this._prefs, {DateTime Function()? now, Random? random})
    : _now = now ?? DateTime.now,
      _random = random ?? Random();

  static const storageKey = 'app_shortcut_usage';
  final SharedPreferences _prefs;
  final DateTime Function() _now;
  final Random _random;
  Future<void> _pending = Future.value();

  Future<T> _serial<T>(Future<T> Function() action) {
    final result = _pending.then((_) => action());
    _pending = result.then<void>((_) {}, onError: (Object _, StackTrace _) {});
    return result;
  }

  _UsageState _read() {
    try {
      final json = jsonDecode(_prefs.getString(storageKey) ?? '{}');
      if (json is! Map<String, dynamic> || json['schemaVersion'] != 1) {
        return _UsageState();
      }
      final state = _UsageState();
      final values = json['websiteUsage'];
      if (values is Map<String, dynamic>) {
        for (final entry in values.entries) {
          try {
            final value = entry.value as Map<String, dynamic>;
            final last = DateTime.parse(value['lastVisitedAt'] as String);
            final daily = <String, int>{};
            for (final day
                in (value['dailyVisits'] as Map<String, dynamic>).entries) {
              final date = DateTime.tryParse(day.key);
              if (date != null &&
                  _day(date) == day.key &&
                  day.value is int &&
                  (day.value as int) > 0) {
                daily[day.key] = day.value as int;
              }
            }
            state.visits[entry.key] = _Visits(last.toUtc(), daily);
          } catch (_) {
            // One damaged entry must not discard the other websites.
          }
        }
      }
      final fallback = json['fallbackWebsiteIds'];
      if (fallback is List) {
        state.fallback.addAll(fallback.whereType<String>().toSet());
      }
      return state;
    } catch (_) {
      return _UsageState();
    }
  }

  static String _day(DateTime date) => DateTime.utc(
    date.year,
    date.month,
    date.day,
  ).toIso8601String().substring(0, 10);

  void _cleanup(_UsageState state, DateTime now) {
    final today = DateTime.utc(now.year, now.month, now.day);
    final first = _day(today.subtract(const Duration(days: 29)));
    final last = _day(today);
    for (final visits in state.visits.values) {
      visits.daily.removeWhere(
        (day, _) => day.compareTo(first) < 0 || day.compareTo(last) > 0,
      );
    }
    state.visits.removeWhere((_, visits) => visits.daily.isEmpty);
  }

  Future<void> _save(_UsageState state) async {
    final value = jsonEncode({
      'schemaVersion': 1,
      'websiteUsage': {
        for (final entry in state.visits.entries)
          entry.key: {
            'lastVisitedAt': entry.value.last.toIso8601String(),
            'dailyVisits': entry.value.daily,
          },
      },
      'fallbackWebsiteIds': state.fallback,
    });
    if (_prefs.get(storageKey) != value &&
        !await _prefs.setString(storageKey, value)) {
      throw StateError('Could not save shortcut usage');
    }
  }

  Future<void> recordVisit(Site site) => _serial(() async {
    if (!site.enabled) return;
    final now = _now();
    final state = _read();
    _cleanup(state, now);
    final visits = state.visits.putIfAbsent(
      site.id,
      () => _Visits(now.toUtc(), {}),
    );
    visits.last = now.toUtc();
    final day = _day(now);
    visits.daily[day] = (visits.daily[day] ?? 0) + 1;
    await _save(state);
    notifyListeners();
  });

  Future<List<Site>> rankedSites(Catalog catalog) => _serial(() async {
    final state = _read();
    _cleanup(state, _now());
    final sites = {
      for (final site in catalog.sites)
        if (site.enabled) site.id: site,
    };
    state.visits.removeWhere((id, _) => !sites.containsKey(id));
    final ranked = state.visits.keys.toList()
      ..sort((a, b) {
        final left = state.visits[a]!;
        final right = state.visits[b]!;
        final count = right.total.compareTo(left.total);
        if (count != 0) return count;
        final last = right.last.compareTo(left.last);
        return last != 0 ? last : a.compareTo(b);
      });
    final selected = ranked.take(3).toList();
    state.fallback.removeWhere((id) => !sites.containsKey(id));
    for (final id in state.fallback) {
      if (selected.length == 3) break;
      if (!selected.contains(id)) selected.add(id);
    }
    final remaining = sites.keys.where((id) => !selected.contains(id)).toList()
      ..shuffle(_random);
    for (final id in remaining) {
      if (selected.length == 3) break;
      selected.add(id);
      if (!state.fallback.contains(id)) state.fallback.add(id);
    }
    await _save(state);
    return [for (final id in selected) sites[id]!];
  });

  Future<void> reset(Catalog catalog) async {
    await _serial(() => _save(_UsageState()));
    await rankedSites(catalog);
    notifyListeners();
  }
}

class _UsageState {
  final visits = <String, _Visits>{};
  final fallback = <String>[];
}

class _Visits {
  _Visits(this.last, this.daily);
  DateTime last;
  final Map<String, int> daily;
  int get total => daily.values.fold(0, (sum, count) => sum + count);
}
