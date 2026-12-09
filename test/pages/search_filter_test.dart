import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:movieapps/src/core/catalog.dart';
import 'package:movieapps/src/core/settings.dart';
import 'package:movieapps/src/pages/search_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('multi-category sites appear once and match either category', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final settings = await SiteSettings.load();
    await settings.setSearchSites({});
    final catalog = Catalog.parse(
      File('assets/catalog/websites.json').readAsStringSync(),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: SearchPage(catalog: catalog, settings: settings, query: 'test'),
      ),
    );
    await tester.tap(find.byTooltip('Filter'));
    await tester.pumpAndSettle();
    expect(find.text('หนัง/ซีรี่ย์'), findsNothing);
    expect(find.text('Spotify'), findsOneWidget);
    expect(find.text('SerieDay'), findsOneWidget);
    await tester.tap(find.widgetWithText(ChoiceChip, 'หนัง'));
    await tester.pumpAndSettle();
    expect(find.text('SerieDay'), findsOneWidget);
    expect(find.text('Movie2FreeHD'), findsNothing);
    await tester.tap(find.widgetWithText(ChoiceChip, 'ซีรี่ย์'));
    await tester.pumpAndSettle();
    expect(find.text('SerieDay'), findsNothing);
    await tester.tap(find.widgetWithText(ChoiceChip, 'หนัง'));
    await tester.pumpAndSettle();
    expect(find.text('SerieDay'), findsOneWidget);
    expect(find.text('Movie2FreeHD'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
  });
}
