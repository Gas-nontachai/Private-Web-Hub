import unittest

from tool.android.check_pip import check, playback_is_playing, task_is_pinned


PACKAGE = 'com.nonthachai.muan.tvpreview'
PLAYING = f'''    Muan {PACKAGE}/Muan/325 (userId=0)
      package={PACKAGE}
      active=true
      state=PlaybackState {{state=PLAYING(3), position=15000}}
'''
FULLSCREEN = f'  * Task{{123 #1 type=standard I={PACKAGE}/.MainActivity mode=fullscreen}}'
PINNED = FULLSCREEN.replace('mode=fullscreen', 'mode=pinned')


class PipCheckTest(unittest.TestCase):
    def test_recents_keeps_playing_without_pip(self):
        check('recents', FULLSCREEN, PLAYING, PACKAGE)
        with self.assertRaisesRegex(AssertionError, 'before choosing'):
            check('recents', PINNED, PLAYING, PACKAGE)

    def test_switch_and_home_require_playing_and_pip(self):
        for stage in ('switched', 'home'):
            check(stage, PINNED, PLAYING, PACKAGE)
            with self.assertRaisesRegex(AssertionError, 'not in PiP'):
                check(stage, FULLSCREEN, PLAYING, PACKAGE)
            with self.assertRaisesRegex(AssertionError, 'not PLAYING'):
                check(stage, PINNED, PLAYING.replace('PLAYING(3)', 'PAUSED(2)'), PACKAGE)

    def test_other_sessions_cannot_hide_missing_playback(self):
        other = PLAYING.replace(PACKAGE, 'com.example.other')
        missing = PLAYING.split('      state=')[0]
        self.assertFalse(playback_is_playing(missing + other, PACKAGE))
        self.assertFalse(playback_is_playing(other, PACKAGE))
        self.assertTrue(playback_is_playing(other + PLAYING, PACKAGE))
        self.assertTrue(playback_is_playing(PLAYING.replace('PLAYING(3)', 'PAUSED(2)') + PLAYING, PACKAGE))

    def test_only_the_app_task_counts_as_pip(self):
        other = PINNED.replace(PACKAGE, 'com.example.other')
        self.assertFalse(task_is_pinned(FULLSCREEN + '\n' + other, PACKAGE))
        self.assertFalse(task_is_pinned(PINNED.replace(PACKAGE, PACKAGE + '.other'), PACKAGE))
        self.assertTrue(task_is_pinned(PINNED.replace('I=', 'A=10483:'), PACKAGE))


if __name__ == '__main__':
    unittest.main()
