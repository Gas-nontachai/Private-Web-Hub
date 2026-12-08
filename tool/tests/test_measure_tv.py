import unittest

from tool.android.measure_tv import processes, total_pss


class MeasureTvTests(unittest.TestCase):
    def test_memory_formats_and_disappeared_renderer(self):
        self.assertEqual(total_pss(' TOTAL PSS: 12345 TOTAL RSS: 22222'), 12345)
        self.assertEqual(total_pss('   TOTAL   12345  90  80'), 12345)
        self.assertIsNone(total_pss('No process found'))

    def test_includes_app_and_renderer_candidates_without_other_apps(self):
        self.assertEqual(processes('PID NAME\n10 app.test\n11 app.test:service\n12 com.google.android.webview:sandboxed_process0\n13 other.app\n14 app.testing', 'app.test'),
                         [('10', 'app.test'), ('11', 'app.test:service'), ('12', 'com.google.android.webview:sandboxed_process0')])
