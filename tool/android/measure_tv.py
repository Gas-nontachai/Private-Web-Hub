"""Sample app PSS and candidate WebView renderer PSS/CPU through an attached ADB device."""
import argparse
import json
import re
import subprocess
import time


def total_pss(text):
    match = re.search(r'TOTAL PSS:\s*(\d+)', text) or re.search(r'^\s*TOTAL\s+(\d+)', text, re.M)
    return int(match[1]) if match else None


def processes(text, package):
    return [(pid, name) for line in text.splitlines()
            if len(parts := line.split()) == 2
            for pid, name in [parts]
            if pid.isdecimal() and (name == package or name.startswith(package + ':')
                                    or ('webview' in name and 'sandboxed_process' in name))]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial', help='ADB serial; required when multiple devices are attached')
    parser.add_argument('--package', default='com.nonthachai.privatewebhub.tvpreview')
    parser.add_argument('--seconds', type=int, default=60)
    args = parser.parse_args()
    if not 5 <= args.seconds <= 1800:
        parser.error('--seconds must be between 5 and 1800')
    prefix = ['adb'] + (['-s', args.serial] if args.serial else [])

    def adb(*command):
        return subprocess.check_output(prefix + list(command), text=True, timeout=20)

    adb('get-state')
    print(json.dumps({'device': adb('shell', 'getprop', 'ro.product.model').strip(),
                      'abis': adb('shell', 'getprop', 'ro.product.cpu.abilist').strip(),
                      'package': args.package, 'rendererAttribution': 'candidates; may include other apps'}), flush=True)
    started = time.monotonic()
    while time.monotonic() - started < args.seconds:
        sample_start = time.monotonic()
        found = processes(adb('shell', 'ps', '-A', '-o', 'PID,NAME'), args.package)
        if not any(name == args.package for _, name in found):
            raise SystemExit('Target app is not running; open it or supply the correct --package.')
        memory = []
        for pid, name in found:
            text = adb('shell', 'dumpsys', 'meminfo', pid)
            memory.append({'pid': pid, 'name': name, 'pssKiB': total_pss(text)})
        cpu = adb('shell', 'top', '-b', '-n', '1', '-p', ','.join(pid for pid, _ in found))
        pids = {pid for pid, _ in found}
        cpu_lines = [line.strip() for line in cpu.splitlines()
                     if line.split() and line.split()[0] in pids]
        print(json.dumps({'elapsedSeconds': round(time.monotonic() - started, 1),
                          'memory': memory, 'cpuHeader': next((line.strip() for line in cpu.splitlines() if 'PID' in line and 'CPU' in line), ''),
                          'cpu': cpu_lines}), flush=True)
        remaining = min(5 - (time.monotonic() - sample_start), args.seconds - (time.monotonic() - started))
        if remaining > 0:
            time.sleep(remaining)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, subprocess.SubprocessError) as error:
        raise SystemExit(f'ADB capture failed: {error}') from error
