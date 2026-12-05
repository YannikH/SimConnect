# ESP32-S2 panel hang: debugging notes

State as of 5 December 2026. Carried over from the earlier `C:\Work\DcsBiosDebug` tool, whose
features now live in this project under `DcsBios\`.

## The problem

A sim panel (lights, switches, indicators) driven by an ESP32-S2 stops responding at random
moments during a DCS session. Everything connected to it stays dead until the board is reset.
There is no access to the firmware source. Other DCS-BIOS serial devices on the same PC do not
hang, so a PC-side cause is considered unlikely.

The goal is to find what triggers the hang and to reproduce it on demand.

## The setup

- **Board:** WEMOS / LOLIN S2 Mini V1.0.0 (details under [The board](#the-board)).
- **Connection:** the board's own USB-C port, native USB, no bridge chip. It was COM25 on the PC
  where the debugging happens. That PC is someone else's, so nothing can be installed there
  beyond what is copied over.
- **Data:** the DCS-BIOS export stream at 250000 baud, normally fed by `connect-serial-port.cmd`.
  The debug tool takes that script's place for this one port.

## What has been observed

1. **In the hung state, writes to the board time out.** The log showed, every 3 seconds:
   `PORT LOST: COM25 - IOException: The semaphore timeout period has expired`, followed by a
   successful reopen, then the same error again.
2. **Pressing RST brings the board back.** No unplugging is needed.

## Current reading

- **Power and hardware are fine.** A reset alone recovers it; unplugging only ever helped because
  it also resets the chip.
- **The firmware gets stuck and does not recover by itself.** A crash would normally reboot the
  board. So it is stuck somewhere its watchdogs do not cover.
- **Most likely the firmware's main loop is stuck while USB keeps running.** The 3-second rhythm
  matches the tool's 2-second write timeout plus its 0.5-second reopen delay, and the port
  reopened quickly every time. That is what a board looks like that still answers USB but has
  stopped reading the data sent to it. Windows reports the blocked write with the "semaphore
  timeout" text. **This has not been confirmed on hardware.**
- **A common cause of that pattern** is waiting forever on a peripheral, for example a locked-up
  I2C bus to a port expander, LED driver or display. This is a guess at the category, not a
  finding.

An earlier reading, that the whole chip including USB was frozen, was too strong and is
withdrawn.

## Still open

- **Is the trigger specific data, or noise/timing?** Not known. The replay test below answers it.
- **Did the panel run normally through the tool before the first error?** Not stated. If the
  errors start right after connecting, the way the tool opens the port could be the trigger
  rather than the real hang; try with RTS off.
- **What was sent just before the first error?** It is in the capture file from that session,
  which has not been looked at yet.
- **Does the hung board still send anything?** If flipping a switch on the hung panel still
  produces a line from the device, only the receiving side is stuck.
- **The port's USB ID.** `303A:80C2` would confirm the firmware was built with the LOLIN S2 Mini
  board definition, which matters for the serial pin below.

## Next steps, most useful first

1. **Replay the capture from shortly before the hang.** Recovery is one press of RST, so
   repeated attempts are cheap.
   - Hangs at the same capture time: specific data triggers it. Narrow the time range until it
     is pinned to a few seconds, then to single controls.
   - Never hangs: suspect electrical noise or elapsed time. Compare how long each session ran
     before hanging, and whether many lights switched at that moment.
2. **Read the firmware out of the board** (see below). The library names in it show which
   peripherals the firmware talks to, and which serial pins it uses.
3. **Listen for serial output with the Mega** (see below). It is a long shot on this board.
4. **Use RST as the workaround** until the cause is found.

## The board

From the official schematic (`sch_s2_mini_v1.0.0.pdf` on wemos.cc) and the Arduino board
definition (`variants/lolin_s2_mini/pins_arduino.h` in arduino-esp32):

- **Chip:** ESP32-S2 with 4 MB flash. USB-C is wired straight to the chip (GPIO19/20).
- **Buttons:** `RST` (reset) and `0` (GPIO0, boot).
- **Onboard LED:** GPIO15.
- **Header pins:** EN, 3V3, VBUS, GND, GPIO 1–18, 21 and 33–40.
- **GPIO43 (the chip's default serial TX) is not on any header pin.** The boot messages the chip
  always prints there cannot be reached.
- **Arduino default serial pins for this board: TX = GPIO39, RX = GPIO37.** If the firmware opens
  its hardware serial port with the defaults, output appears on pin 39.
- **The pins are 3.3 V only.** Never connect a 5 V output to them.

## Listening on pin 39 with an Arduino Mega 2560

Wiring, two wires only:

| S2 Mini | Mega 2560 |
|---|---|
| GND | GND |
| 39 | 19 (RX1) |

Never wire a Mega output to the S2 Mini; the Mega's outputs are 5 V.

Sketch, uploaded once:

```cpp
void setup() {
  Serial.begin(115200);   // USB to the PC
  Serial1.begin(115200);  // pin 19, from the S2 Mini
}

void loop() {
  while (Serial1.available()) Serial.write(Serial1.read());
}
```

Open the Mega's COM port at 115200 baud as a second device. Crash or boot text
(`Guru Meditation`, `Backtrace:`, `rst:0x`, `Brownout`, `abort()`) at the moment of the hang
would name the cause.

Limits:

- It is not known whether the firmware uses that serial port, or whether crash output goes there.
- Pin 39 may be in use by the panel for a light or switch. Listening does no harm, but then it
  carries no text.
- Silence proves nothing, and there is no boot message to confirm the wiring with.
- A clone Mega with a CH340 USB chip may need its driver on the other PC.

## Reading the firmware out

This copies the flash to a file and changes nothing on the board. It needs Python and esptool on
the PC that does it.

1. Hold `0`, press and release `RST`, release `0`. The board reappears as a different COM port
   (download mode).
2. Run, with that port number:

   ```
   pip install esptool
   esptool --chip esp32s2 --port COMx read_flash 0 0x400000 s2mini-firmware.bin
   ```

   The exact command spelling differs between esptool versions (`read_flash` or `read-flash`);
   `esptool --help` shows which. These commands were written from memory and not run.
3. Press `RST` to return to normal operation.

Then search the file for readable text: library and file names (`Wire`, `I2C`, `MCP23`, `PCF8574`,
`HT16K33`, `MAX7219`, `TM1637`, `DcsBios`), pin numbers in messages, and version strings.

## What the tool's alerts mean for this board

- **WRITE STALLED:** the board stopped taking data but is still on USB. This is the expected
  signature of the hang.
- **PORT LOST, port gone from Windows:** the board reset or dropped off USB.
- **PORT LOST, port still listed:** the board is attached but a request other than a write
  failed.
- **Crash/boot output:** the firmware printed crash or reboot text on its USB serial port.

Change made on 5 December 2026 in `DcsBios\Links.cs`: a write that fails with "The semaphore
timeout period has expired" (Windows error 121) is now reported as WRITE STALLED and the port is
kept open. Before, it was reported as PORT LOST and the port was closed and reopened every few
seconds. The change compiles; it has not been run against the board.
