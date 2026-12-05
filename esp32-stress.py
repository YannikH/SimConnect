#!/usr/bin/env python3
"""
esp32-stress.py  -  Try to trigger the Tek F18 ECM Control panel hang on demand.

Background is in ESP32-HangDebugging.md. In short: an ESP32-S2 panel driven by the
DCS-BIOS export stream stops responding at random during a session; a PC-side write
then blocks ("semaphore timeout", Windows error 121) while the board still answers
USB, until RST is pressed.

This script takes the place of connect-serial-port.cmd for that one port and feeds
the board DCS-BIOS export data on purpose, in a few different ways, while watching for
the stall. When the board stops taking data, the exact bytes sent just before are
printed and written to a log, so a run narrows down what triggers it.

The firmware dump (see ESP32-HangDebugging.md) shows the panel drives plain GPIO,
analog in, PWM (LEDC) and addressable RGB LEDs (neopixel/RMT). The RMT and LEDC paths
are the most plausible place for a "waiting forever on a peripheral" stall, so the
'sweep' and 'stress' modes hammer changing values across many addresses to exercise
them. The 'fuzz' mode instead pokes at the export-stream parser with malformed frames.

Protocol (mirrors ExportParser / FrameBuilder in DcsBios/ExportProtocol.cs):
    stream = 0x55 0x55 0x55 0x55, then repeated [addr u16][count u16][count*2 data bytes]
    all little-endian; count is a number of data BYTES; a write to 0xFFFE ends a frame.

Nothing here can harm the board: it only sends serial data. Recovery from any hang it
causes is one press of RST. It writes only to the panel's CDC serial port, never to the
HID joystick the same board also exposes.

Requires: Python 3.8+, pyserial (`pip install pyserial`).

Examples:
    python esp32-stress.py --list
    python esp32-stress.py --port COM25 --mode sweep
    python esp32-stress.py --port COM25 --mode stress --rate 2000
    python esp32-stress.py --port COM25 --mode fuzz
    python esp32-stress.py --port COM25 --mode replay --capture session.bin
"""

import argparse
import sys
import time
import threading
import random
from collections import deque
from datetime import datetime

try:
    import serial
    import serial.tools.list_ports as list_ports
except ImportError:
    sys.exit("pyserial is required.  Install it with:  pip install pyserial")


# --- DCS-BIOS export stream, per DcsBios\ExportProtocol.cs -------------------

SYNC = bytes([0x55, 0x55, 0x55, 0x55])
FRAME_END_ADDRESS = 0xFFFE
ESP32_VID = 0x303A  # Espressif; the LOLIN S2 Mini enumerates as 303A:xxxx


def _append_write(buf, address, data):
    """Append one [addr][count][data] write access. data length must be even.

    Splits the payload so it never itself contains the 4-byte sync run, matching
    FrameBuilder.AppendWrite so the firmware's parser never mis-syncs on real data.
    """
    if address % 2 or len(data) % 2:
        raise ValueError("address and data length must be even")
    off, length = 0, len(data)
    while length > 0:
        ln = min(length, 1024)
        # cut the chunk short if a 0x55 0x55 0x55 0x55 run starts inside it
        run = -1
        for i in range(ln - 3):
            if data[off + i] == 0x55 and data[off + i + 1] == 0x55 \
               and data[off + i + 2] == 0x55 and data[off + i + 3] == 0x55:
                run = i
                break
        if run >= 0:
            ln = (run + 2) & ~1
        buf += bytes([address & 0xFF, (address >> 8) & 0xFF, ln & 0xFF, (ln >> 8) & 0xFF])
        buf += data[off:off + ln]
        address += ln
        off += ln
        length -= ln


def _append_frame_end(buf, end_word=0):
    if end_word == 0x5555:
        end_word = 0x5554  # would merge with the next sync run
    buf += bytes([0xFE, 0xFF, 0x02, 0x00, end_word & 0xFF, (end_word >> 8) & 0xFF])


def build_frame(writes, end_word=0):
    """One complete frame: sync, each (address, data) write, then the end marker."""
    buf = bytearray(SYNC)
    for address, data in writes:
        _append_write(buf, address, data)
    _append_frame_end(buf, end_word)
    return bytes(buf)


def u16(value):
    return bytes([value & 0xFF, (value >> 8) & 0xFF])


# --- the known control-output addresses are NOT in the dump (outputs are stored
#     as numeric addresses, not names), so sweep/stress cover the address space
#     instead. The F/A-18C export block sits roughly in 0x7400..0x7700; we cover a
#     wider range so we are sure to hit whatever this panel listens to. -----------

SWEEP_LO = 0x0000
SWEEP_HI = 0x7A00  # even addresses below the frame-end marker region


# --- link with stall / port-loss detection ---------------------------------

class Link:
    def __init__(self, port, baud, dtr, rts, write_timeout, log):
        self.port_name = port
        self.baud = baud
        self.dtr = dtr
        self.rts = rts
        self.write_timeout = write_timeout
        self.log = log
        self.ser = None
        self.rx_bytes = 0
        self.rx_text = bytearray()
        self._stop = False
        self._reader = None

    def open(self):
        self.ser = serial.Serial()
        self.ser.port = self.port_name
        self.ser.baudrate = self.baud
        self.ser.bytesize = serial.EIGHTBITS
        self.ser.parity = serial.PARITY_NONE
        self.ser.stopbits = serial.STOPBITS_ONE
        self.ser.timeout = 0.2           # read timeout
        self.ser.write_timeout = self.write_timeout
        # set control lines before open so we don't pulse them
        self.ser.dtr = self.dtr
        self.ser.rts = self.rts
        self.ser.open()
        self.ser.reset_input_buffer()
        self.ser.reset_output_buffer()
        self._reader = threading.Thread(target=self._read_loop, daemon=True, name="rx")
        self._reader.start()

    def _read_loop(self):
        crash_markers = (b"Guru Meditation", b"Backtrace:", b"rst:0x", b"Brownout",
                         b"abort()", b"panic", b"assert")
        while not self._stop:
            try:
                data = self.ser.read(4096)
            except Exception:
                return
            if not data:
                continue
            self.rx_bytes += len(data)
            self.rx_text += data
            if len(self.rx_text) > 8192:
                del self.rx_text[:-8192]
            for m in crash_markers:
                if m in self.rx_text:
                    self.log.event(f"!! CRASH/BOOT TEXT from board: contains {m!r}")
                    # show a window around it
                    i = self.rx_text.find(m)
                    snippet = bytes(self.rx_text[max(0, i - 40):i + 120])
                    self.log.event(f"   ...{snippet!r}...")
                    self.rx_text.clear()
                    break

    def write(self, data):
        """Returns 'ok', 'stalled', or 'noport'. 'stalled' is the hang signature."""
        try:
            self.ser.write(data)
            return "ok"
        except serial.SerialTimeoutException:
            return "stalled"
        except (serial.SerialException, OSError) as ex:
            # distinguish port vanished vs other failure
            msg = str(ex)
            if "semaphore timeout" in msg.lower() or "121" in msg:
                return "stalled"
            self.log.event(f"write failed: {ex!r}")
            return "noport"

    def port_present(self):
        names = [p.device for p in list_ports.comports()]
        return self.port_name in names

    def close(self):
        self._stop = True
        try:
            if self.ser and self.ser.is_open:
                self.ser.close()
        except Exception:
            pass


class Log:
    def __init__(self, path):
        self.f = open(path, "w", encoding="utf-8", buffering=1)
        self.path = path

    def _stamp(self):
        return datetime.now().strftime("%H:%M:%S.%f")[:-3]

    def event(self, msg):
        line = f"[{self._stamp()}] {msg}"
        print(line, flush=True)
        self.f.write(line + "\n")

    def close(self):
        self.f.close()


# --- the stress session -----------------------------------------------------

def run(args):
    log = Log(args.logfile)
    log.event(f"log: {args.logfile}")
    log.event(f"port={args.port} baud={args.baud} mode={args.mode} "
              f"rate={args.rate}/s dtr={args.dtr} rts={args.rts} "
              f"write_timeout={args.write_timeout}s")

    link = Link(args.port, args.baud, args.dtr, args.rts, args.write_timeout, log)
    try:
        link.open()
    except Exception as ex:
        log.event(f"could not open {args.port}: {ex}")
        log.close()
        return 2
    log.event("port open; sending. Press Ctrl+C to stop.")

    # ring buffer of the last frames sent, so we can show what preceded a stall
    recent = deque(maxlen=12)
    frames = frame_generator(args)

    interval = 1.0 / args.rate if args.rate > 0 else 0.0
    sent = 0
    start = time.time()
    next_status = start + 5.0
    stall_start = None

    try:
        for frame, desc in frames:
            recent.append((time.time(), desc, frame))
            status = link.write(frame)
            sent += 1

            if status == "ok":
                if stall_start is not None:
                    down = time.time() - stall_start
                    log.event(f"RECOVERED after {down:.1f}s (board is taking data again)")
                    stall_start = None
            elif status == "stalled":
                if stall_start is None:
                    stall_start = time.time()
                    log.event("")
                    log.event("==== WRITE STALLED - the board stopped taking data ====")
                    log.event(f"after {sent} frames, {time.time() - start:.1f}s into the run")
                    log.event(f"board still on USB: {link.port_present()}; "
                              f"bytes received back so far: {link.rx_bytes}")
                    log.event("last frames sent, oldest first:")
                    for t, d, f in recent:
                        log.event(f"   +{t - start:7.2f}s  {d}  [{f[:24].hex(' ')}"
                                  f"{' ...' if len(f) > 24 else ''}]")
                    log.event("flip a switch on the panel now: if a line appears below, "
                              "only the receiving side is stuck.")
                    log.event("press RST to recover. Still trying to write...")
                # keep retrying so we notice recovery; don't spin too fast
                time.sleep(0.5)
                continue
            elif status == "noport":
                if link.port_present():
                    log.event("PORT LOST but still listed: a request other than a write failed.")
                else:
                    log.event("PORT GONE from Windows: the board reset or dropped off USB.")
                time.sleep(0.5)
                continue

            now = time.time()
            if now >= next_status:
                rate = sent / (now - start)
                log.event(f"... {sent} frames sent ({rate:.0f}/s), "
                          f"rx={link.rx_bytes} bytes, "
                          f"{'STALLED' if stall_start else 'ok'}")
                next_status = now + 5.0

            if interval:
                time.sleep(interval)

    except KeyboardInterrupt:
        log.event("stopped by user.")
    finally:
        dur = time.time() - start
        log.event(f"done: {sent} frames in {dur:.1f}s, rx={link.rx_bytes} bytes")
        if stall_start:
            log.event("ended while STALLED.")
        link.close()
        log.close()
    return 0


def frame_generator(args):
    """Yields (frame_bytes, description) forever (or until the capture ends)."""
    mode = args.mode
    rng = random.Random(args.seed)

    if mode == "normal":
        # steady, well-formed traffic: a handful of addresses with slowly changing
        # values, like a quiet cockpit. Baseline - does the board survive the tool?
        counter = 0
        addrs = [0x7400, 0x7402, 0x7440, 0x7480, 0x74C0, 0x7500]
        while True:
            a = addrs[counter % len(addrs)]
            yield build_frame([(a, u16(counter * 3 & 0xFFFF))]), f"normal addr=0x{a:04X}"
            counter += 1

    elif mode == "sweep":
        # walk every even address across the block, changing each value every pass.
        # surest way to drive whatever outputs (GPIO / PWM / neopixel) this panel has.
        passno = 0
        while True:
            for a in range(SWEEP_LO, SWEEP_HI, 2):
                val = (a + passno * 0x1111) & 0xFFFF
                yield build_frame([(a, u16(val))]), f"sweep pass {passno} addr=0x{a:04X}"
            passno += 1

    elif mode == "stress":
        # big frames that rewrite a wide span of addresses with fast-changing values,
        # the hardest workout for the output drivers (LEDC channels, RMT/neopixel).
        span_words = 64
        passno = 0
        while True:
            base = SWEEP_LO + (passno * span_words * 2) % (SWEEP_HI - span_words * 2)
            base &= ~1
            data = bytearray()
            for i in range(span_words):
                data += u16((passno * 7 + i * 101) & 0xFFFF)
            yield build_frame([(base, bytes(data))]), \
                f"stress base=0x{base:04X} x{span_words}w"
            passno += 1

    elif mode == "fuzz":
        # malformed / edge-case frames aimed at the parser state machine. Each is a
        # guess at a firmware bug; a stall right after one names the trigger.
        cases = _fuzz_cases(rng)
        i = 0
        while True:
            frame, desc = cases[i % len(cases)]
            # vary payloads a little each cycle so repeated passes aren't identical
            yield frame, f"fuzz[{i % len(cases)}] {desc}"
            i += 1

    elif mode == "replay":
        if not args.capture:
            raise SystemExit("--mode replay needs --capture <file>")
        for frame, desc in _replay_frames(args.capture):
            yield frame, desc
        # replay is finite; signal end by returning
        return

    else:
        raise SystemExit(f"unknown mode: {mode}")


def _fuzz_cases(rng):
    """A fixed list of hand-built edge cases. Order is stable so a stall is reproducible."""
    cases = []

    # 1. count field huge, but few data bytes follow then a new sync -> parser should
    #    treat following bytes as data and re-sync on 0x55x4; tests desync handling.
    buf = bytearray(SYNC)
    buf += u16(0x7400) + u16(0xFFFF) + bytes([0x12, 0x34])
    cases.append((bytes(buf), "count=0xFFFF, 2 data bytes"))

    # 2. write exactly at the frame-end address with a non-zero value
    cases.append((build_frame([], end_word=0xABCD), "bare frame-end 0xFFFE=0xABCD"))

    # 3. write to address 0x0000
    cases.append((build_frame([(0x0000, u16(0xFFFF))]), "write addr=0x0000"))

    # 4. maximum single write: 1024 words to one base address
    big = bytes((i & 0xFF for i in range(2048)))
    cases.append((build_frame([(0x6000, big)]), "1024-word write"))

    # 5. many tiny writes in one frame (lots of headers)
    writes = [(0x7000 + i * 2, u16(i)) for i in range(64)]
    cases.append((build_frame(writes), "64 separate writes in one frame"))

    # 6. count = 0 (header with no data) then a real write - legal but unusual
    buf = bytearray(SYNC)
    buf += u16(0x7400) + u16(0x0000)      # zero-count write
    buf += u16(0x7402) + u16(0x0001) + u16(0x55AA)
    _append_frame_end(buf)
    cases.append((bytes(buf), "zero-count header then write"))

    # 7. sync run embedded mid-stream (extra 0x55s) to force a re-sync
    buf = bytearray(SYNC)
    buf += u16(0x7400) + u16(0x0001) + bytes([0x55, 0x55])
    buf += bytes([0x55, 0x55])            # completes a 4-byte run -> re-sync
    buf += u16(0x7402) + u16(0x0001) + u16(0x1234)
    _append_frame_end(buf)
    cases.append((bytes(buf), "embedded sync run mid-frame"))

    # 8. truncated frame: header promises data that never comes before the next sync
    buf = bytearray(SYNC)
    buf += u16(0x7400) + u16(0x0008)      # promises 8 words
    buf += u16(0x1111) + u16(0x2222)      # only 2 provided, then...
    buf += SYNC                           # ...a fresh frame starts
    buf += u16(0x7500) + u16(0x0001) + u16(0x3333)
    _append_frame_end(buf)
    cases.append((bytes(buf), "truncated frame, new sync mid-data"))

    # 9. a frame with no frame-end marker, followed immediately by sync
    buf = bytearray(SYNC)
    buf += u16(0x7400) + u16(0x0001) + u16(0x4444)
    cases.append((bytes(buf), "frame with no end marker"))

    # 10. odd/degenerate: address 0xFFFC (just below frame-end) then rollover
    cases.append((build_frame([(0xFFFC, u16(0x0001) + u16(0x0002))]),
                  "write spanning 0xFFFC->0xFFFE (frame end mid-write)"))

    return cases


def _replay_frames(path):
    """Replay a capture written by this project's CaptureWriter.

    The capture format is this project's own (DcsBios/CaptureFiles.cs). We don't parse
    it here; instead we read the file as a raw byte log of the export stream and chunk
    it into frames on the sync pattern, which is enough to re-feed the board. If your
    capture is the raw serial bytes, this replays them faithfully; if it is the
    structured record format, use the C# ReplayRunner instead.
    """
    with open(path, "rb") as fh:
        raw = fh.read()
    # split on sync; re-prepend sync to each chunk
    parts = raw.split(SYNC)
    idx = 0
    for p in parts:
        if not p:
            continue
        idx += 1
        yield SYNC + p, f"replay chunk {idx} ({len(p)} bytes)"


def list_candidate_ports():
    print("COM ports:")
    for p in list_ports.comports():
        vid = f"{p.vid:04X}" if p.vid is not None else "----"
        pid = f"{p.pid:04X}" if p.pid is not None else "----"
        mark = "  <-- Espressif (likely the S2)" if p.vid == ESP32_VID else ""
        print(f"  {p.device:8}  VID:PID={vid}:{pid}  {p.description}{mark}")
    print("\nThe panel is the Espressif one (VID 303A). If none is shown, the board is")
    print("not plugged in, or it is in download mode under a different port.")


def main():
    ap = argparse.ArgumentParser(
        description="Feed DCS-BIOS export data to the ESP32-S2 panel to try to trigger the hang.",
        formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true", help="list COM ports and exit")
    ap.add_argument("--port", help="e.g. COM25 (the panel's CDC serial port)")
    ap.add_argument("--baud", type=int, default=250000, help="default 250000")
    ap.add_argument("--mode", default="sweep",
                    choices=["normal", "sweep", "stress", "fuzz", "replay"],
                    help="normal=quiet baseline, sweep=every address, "
                         "stress=big fast-changing frames, fuzz=malformed frames, "
                         "replay=re-feed a capture")
    ap.add_argument("--rate", type=float, default=500,
                    help="frames per second (0 = as fast as possible). default 500")
    ap.add_argument("--write-timeout", type=float, default=2.0, dest="write_timeout",
                    help="seconds a write may block before it counts as STALLED (default 2)")
    ap.add_argument("--dtr", action="store_true", default=True,
                    help="assert DTR (default on; some CDC stacks need it)")
    ap.add_argument("--no-dtr", action="store_false", dest="dtr")
    ap.add_argument("--rts", action="store_true", default=False,
                    help="assert RTS (default off; see the 'RTS off' note in the md)")
    ap.add_argument("--capture", help="capture file for --mode replay")
    ap.add_argument("--seed", type=int, default=1, help="fuzz RNG seed (default 1)")
    ap.add_argument("--logfile", default=None, help="log path (default auto-named)")
    args = ap.parse_args()

    if args.list:
        list_candidate_ports()
        return 0
    if not args.port:
        ap.error("--port is required (or use --list). The panel is the Espressif / VID 303A port.")
    if args.logfile is None:
        args.logfile = f"esp32-stress-{args.mode}-{datetime.now():%Y%m%d-%H%M%S}.log"

    return run(args)


if __name__ == "__main__":
    sys.exit(main())
