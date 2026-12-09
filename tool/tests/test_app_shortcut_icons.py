import json
from pathlib import Path
import re
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]


class ShortcutIconTests(unittest.TestCase):
    def test_bundled_catalog_icons_exist_and_survive_resource_shrinking(self):
        dart = (ROOT / 'lib/src/core/app_shortcuts.dart').read_text()
        icons = dict(re.findall(r"'([^']+)': '(shortcut_[^']+)'", dart))
        catalog = json.loads((ROOT / 'assets/catalog/websites.json').read_text())
        self.assertEqual(set(icons), {site['id'] for site in catalog['sites']})
        res = ROOT / 'android/app/src/main/res'
        android = '{http://schemas.android.com/apk/res/android}'
        for name in [*icons.values(), 'shortcut_favorites', 'shortcut_web']:
            with self.subTest(icon=name):
                vector = ET.parse(res / 'drawable' / f'{name}.xml').getroot()
                self.assertEqual(vector.tag, 'vector')
                paths = vector.findall('path')
                self.assertGreaterEqual(len(paths), 2)
                self.assertTrue(all(path.get(android + 'pathData') for path in paths))
        keep = ET.parse(res / 'raw/keep.xml').getroot()
        self.assertIn('@drawable/shortcut_*', keep.get('{http://schemas.android.com/tools}keep'))


if __name__ == '__main__':
    unittest.main()
