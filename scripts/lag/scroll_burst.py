# Scroll lag, measured from outside (README, Develop, "When scrolling lags"): drives a real agent-pane binary in a
# pty, opens a pane, sends a burst of SGR wheel reports, and prints frames and bytes written and how long the output
# took to settle after the last report. CHUNK (bytes per read) and NAP (seconds between reads) throttle the reader to
# stand in for a terminal that drains slowly; the default reads as fast as it can, which is what iTerm2 does.
#
#   python3 scripts/lag/scroll_burst.py <node> <dist/cli.js> follow <cols> <rows> <events> <gap_s> <session-id>
#   python3 scripts/lag/scroll_burst.py <node> <dist/cli.js> dash   <cols> <rows> <events> <gap_s>
#
# `dash` enters the dashboard's first row, which is whichever session is newest: pin a session with `follow` to
# compare two builds. Frames are counted by their synchronized-update opener; settled is the last output before
# the first 300 ms of silence (the view redraws once a second for ages, so a longer window measures those).
import os, pty, sys, time, select, fcntl, termios, struct

CHUNK = int(os.environ.get('CHUNK', '65536'))
NAP = float(os.environ.get('NAP', '0'))
node, cli, mode, cols, rows, n, gap = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6]), float(sys.argv[7])
args = [node, cli] if mode == 'dash' else [node, cli, 'follow', '--session', sys.argv[8]]
pid, fd = pty.fork()
if pid == 0:
    os.execv(node, args)
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
log = []  # (t, nbytes, frame starts)


def pump(until):
    while True:
        left = until - time.monotonic()
        if left <= 0:
            return
        r, _, _ = select.select([fd], [], [], left)
        if not r:
            continue
        try:
            b = os.read(fd, CHUNK)
        except OSError:
            return
        log.append((time.monotonic(), len(b), b.count(b'\x1b[?2026h')))
        if NAP:
            time.sleep(NAP)


def settle(quiet=0.6, cap=15):
    end = time.monotonic() + cap
    while time.monotonic() < end:
        before = len(log)
        pump(time.monotonic() + quiet)
        if len(log) == before:
            return


pump(time.monotonic() + 3)
settle()
if mode == 'dash':
    os.write(fd, b'\r')  # enter the first session
    settle()
os.write(fd, b'\r')  # open the cursor's pane
settle()
log.clear()
t0 = time.monotonic()
for i in range(n):
    os.write(fd, b'\x1b[<65;10;10M' if i < n // 2 else b'\x1b[<64;10;10M')
    pump(time.monotonic() + gap)
t_in = time.monotonic()
settle(quiet=1.0, cap=60)
frames = sum(f for _, _, f in log)
# Settled: the last output before the first 300 ms of silence after the burst (age ticks come once a second).
last = t_in
for t, _, _ in log:
    if t <= t_in:
        continue
    if t - last > 0.3:
        break
    last = t
kb = sum(b for _, b, _ in log) / 1024
print(f"{mode} {cols}x{rows} reader {CHUNK}B/{NAP*1000:.0f}ms: {n} events over {t_in - t0:.2f}s; {frames} frames, {kb:.0f} KB; settled {(last - t_in)*1000:.0f} ms after the last event")
os.write(fd, b'q')
time.sleep(0.5)
try:
    os.kill(pid, 9)
except OSError:
    pass
