"""Read-only PiP check after the user manually changes apps; never injects input."""
import argparse
import re
import subprocess


def playback_is_playing(snapshot, package):
    for session in re.split(r'(?m)(?=^ {4}\S)', snapshot):
        if (re.search(rf'(?m)^\s+package={re.escape(package)}$', session) and
                re.search(r'(?m)^\s+state=PlaybackState \{state=PLAYING\(3\)', session)):
            return True
    return False


def task_is_pinned(snapshot, package):
    component = re.compile(rf'[=:]{re.escape(package)}(?=[/\s}}])')
    return any(line.lstrip().startswith('* Task{') and component.search(line) and 'mode=pinned' in line
               for line in snapshot.splitlines())


def check(stage, activities, sessions, package):
    if not playback_is_playing(sessions, package):
        raise AssertionError('Playback is not PLAYING, or the app has no media session')
    pinned = task_is_pinned(activities, package)
    if stage == 'recents' and pinned:
        raise AssertionError('PiP opened before choosing another app')
    if stage != 'recents' and not pinned:
        raise AssertionError('Playback continues, but the app is not in PiP')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial', required=True)
    parser.add_argument('--package', default='com.nonthachai.muan.tvpreview')
    parser.add_argument('stage', choices=('recents', 'switched', 'home'))
    args = parser.parse_args()

    def read(service):
        return subprocess.check_output(['adb', '-s', args.serial, 'shell', 'dumpsys', *service],
                                       text=True, timeout=15)

    try:
        check(args.stage, read(['activity', 'activities']), read(['media_session']), args.package)
    except (AssertionError, subprocess.SubprocessError, OSError) as error:
        parser.exit(1, f'FAIL: {error}\n')
    print(f'PASS: {args.stage}; playback continues; PiP={args.stage != "recents"}')


if __name__ == '__main__':
    main()
