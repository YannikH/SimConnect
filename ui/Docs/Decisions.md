# Decisions

## 2026-12-05 · Plain MUI with a local theme, not NdxUiLib

**Decision:** The UI uses `@mui/material` and `@mui/icons-material` with `Theme/Theme.ts`. No
NdxUiLib, no Nodehex branding.
**Why:** NdxUiLib lives in another (private) repository and this repo's CI builds the UI on its
own. The coding guidelines' Nodehex parts don't apply here.
**Consequence:** Shared widgets live in `Pages/Common`. The theme adds `surface.*` colours and a
`mono` type variant; the canvas mirrors the colours in `Adapters/Litegraph/Look.ts`.

## 2026-12-05 · Pragmatic layers

**Decision:** Schema / Core / Services+Ports / Adapters / State / Pages as in the guidelines, but no
versioned schemas, migrations or fixtures yet.
**Why:** Nothing stored has changed shape; versioning starts with the first change.
**Consequence:** Stored formats (graph files, `DCS_FILE_NAMES` cache, `DCS_BIOS_INSTRUMENTS_V1`)
are unchanged. The first change to any of them adds a `V2` schema, a migration and fixtures.

## 2026-12-05 · One HostPort for the whole host

**Decision:** A single port with typed messages out and decoded events in, implemented by
`WebViewHostAdapter`, which installs every `window.dcs/trc/dcsBios` callback in its constructor.
**Why:** Four modules used to patch `window.dcs` and `window.trc`, and their import order decided
which handlers existed. Gauge lists sent before React mounted were dropped.
**Consequence:** The host is told `PageLoaded` only after every service listens.

## 2026-12-05 · Run state lives in the graph service

**Decision:** Which graph runs is kept in `GraphService`, and the host reports it after a reload
(`onGraphActivated`, with the name stored by `GraphRunner`).
**Why:** It used to be local state in the editor: switching pages showed "not running" while the
device kept running, and a reload showed the graph as "active".
**Consequence:** The status bar shows the running graph and Stop on every page.

## 2026-12-05 · Gauge nodes pick their gauge from a list

**Decision:** Gauge nodes have a combo of connected gauges of their type instead of a typed number.
The value is still stored as `properties.gaugeId`.
**Why:** Typing USB product IDs was error-prone and gave no hint when a gauge was missing.
**Consequence:** Old graphs load unchanged; the host reads the same property. New nodes default to
the first connected gauge of their type.

## 2026-12-05 · Fixes made along the way

- Operator precedence in the aircraft cache rule (`save && a || b`) - now `ShouldCacheConfig`.
- Cached aircraft were re-registered on every render; now once at start-up.
- Gauge list and debug log kept one listener each, so only the last mounted view got updates;
  services keep a listener set.
- litegraph's `serialize()` clears every output's last value, which blanked live values on the
  canvas on Save/Run; the engine adapter now keeps them.
- New graph now tells the host (`NewGraph`), so Save no longer overwrites the previously open file.

## 2026-12-05 · No tests in this pass

**Decision:** No Vitest or Playwright yet.
**Why:** Asked to do the restructure first.
**Consequence:** Checked by `tsc -b`, `npm run lint`, the C# build and a headless render of each
page with fake host data. Core and services are written so tests can be added without moving code.
The DCS-BIOS port was additionally checked with a throwaway C# program (protocol, decoder, test
values, a network device end to end, capture write/read/decode, replay); it is not in the repo.

## 2026-12-05 · Known, not changed: shift_by on DCS-BIOS outputs

Output nodes and the host's `GraphRunner` both compute `raw = value & mask` without `>> shift_by`,
so outputs packed above bit 0 read too high. Left as is so page and host agree; fix both together.
(The DCS-BIOS page's decoder, ported from DcsBiosDebug, does apply the shift.)

## 2026-12-05 · DcsBiosDebug folded into SimConnect; several ports at once

**Decision:** The DCS-BIOS page replaces both the Instruments page and the separate DcsBiosDebug
tool. The host runs any number of devices side by side (`DcsBios/DcsBiosHub.cs`): each COM port
either bridges DCS (replacing connect-serial-port.cmd) or gets test values, and any one can be
recorded, replayed into, test-driven or watched in the decoded log. DcsBiosDebug's core (parser,
decoder, captures, serial link with stall/port-loss detection, replay) was ported to C# 7.3 /
.NET Framework 4.7.2; its capture format is unchanged, so captures open in both.
**Why:** One app instead of three (SimConnect, a bridge program, the debug tool), and debugging one
panel without stopping the others.
**Consequence:**
- Each device has its own writer thread and a bounded queue: a hung panel loses its own packets
  ("Falling behind") instead of holding back DCS's stream for the others or the graphs.
- DCS's stream comes from the app's existing UDP listener (`UdpListener.PacketReceived`), which
  now joins the multicast group on every interface, like DcsBiosDebug.
- Per-port **Record** switch and **Connect when SimConnect starts**, remembered in
  `%LOCALAPPDATA%\DCSBiosTRC\dcsbios.json`. Captures go to `Documents\SimConnect\captures`.
- A replay owns its device until Stop replay; DCS and test values are held back meanwhile.
- Network (Wi-Fi) panels are one more device, test values and replays only. Their frames are
  multicast with loopback, so the app's own listener (and bridged ports) see them too.
- Not ported: DcsBiosDebug's WinForms window, `--snapshot`/`--view` start-up options, and its
  per-session `settings.json`.

## 2026-12-05 · Crash recordings: DCS's stream around a device failure, for all devices

**Decision:** With "Crash recording" on (Devices tab, saved in dcsbios.json), the hub keeps the last
N seconds (default 5) of DCS's packets in memory, plus the cockpit state from just before them
(`CrashRecorder`, fed with every packet). When a DCS-BIOS device reports WRITE STALLED, PORT LOST
or crash/boot output, it saves that state, those packets and the next M seconds (default 2) as one
`crash-<time>.jsonl` in the captures folder. Failures within the window are marked in the same
file. The Replay tab can replay a capture into "All connected devices" at once.
**Why:** A hang often depends on what DCS sent to every panel at that moment, not just one; a
short clip of the shared stream reproduces it without DCS and without recording all the time.
**Consequence:** The file is an ordinary capture (mode "crash"); the starting state is written as
frames at t=0, so a 7-second clip replays into complete panels. Failures during a replay don't
start a new crash recording. Capture file names gained a "-2" suffix when one already exists
(reconnecting within a second used to overwrite the previous capture).

## 2026-12-05 · The DCS-BIOS log is a side panel

**Decision:** The log is no longer a tab: it sits to the right of Devices / Replay / Test values,
resizable (drag the divider) and hideable. Narrower than 900 px it drops the clock, capture time
and direction columns into the row tooltip (direction stays visible as the row colour).
**Why:** Watching the log while changing devices or running a replay.
**Consequence:** The devices table scrolls sideways while the log is open on smaller screens.

## 2026-12-05 · Every COM port is listed; a DCS-BIOS mark decides which are used

**Decision:** The host adds every COM port Windows lists as a device (`DcsBiosHub.SyncPortList`),
with a `DcsBios` flag. Ports found this way start unmarked and are never opened; unmarked ports
that disappear drop off the list (their names are kept). Devices saved before this count as marked.
The Devices tab is a table with the settings as columns; its header row sets a value for all marked
devices, and Connect all / Disconnect all act on marked devices. Changing speed, DTR or RTS on a
connected port reopens it.
**Why:** With several boards plugged in, adding ports one by one and setting each separately was
slow; a table shows them all side by side and makes the "is this a panel?" choice explicit.
**Consequence:** Other serial devices (GPS, modems, programmers) show in the list but are safe:
nothing opens an unmarked port, and the header's DCS-BIOS box is the only way to mark all at once.

## 2026-12-05 · Devices are named by their USB instance ID and follow COM renumbering

**Decision:** A device keeps a fixed key (`Id`, its COM name when added) and separately its current
`Port` and PnP `InstanceId` (from `HKLM\SYSTEM\CurrentControlSet\Enum\{USB,FTDIBUS}`). Names are
stored by instance ID (else COM name) in `dcsbios.json`, for any port, configured or not. When a
device's instance ID shows up under another COM name, it follows (reconnecting if connected) and
logs "<name> moved COM7 -> COM9". Auto-connect waits for that check, and a device only connects
when its own board is on its port.
**Why:** With ~5 boards plugged in, COM numbers say nothing and can change; a renumber could make
the bridge open another board's port.
**Consequence:** The page shows the name first and "COM7 · description" second everywhere.
Instance IDs with `&` in the last part are made up by Windows from the USB location (CH340 boards
without a serial number): those names follow the USB socket, and the rename field says so.
Settings saved before this get the instance ID filled in the first time the port is seen.
