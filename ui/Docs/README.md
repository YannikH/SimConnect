# SimConnect UI

The window of the SimConnect desktop app (DCSBiosTRC.exe): a React page shown in WebView2. It lets
you build node graphs that turn DCS-BIOS cockpit data into values for TRC gauges, run them on the
host, test gauges by hand, bridge DCS-BIOS panels to DCS (several COM ports at once), debug a panel
that hangs (decoded log, recording, replay), and read the gauge log.

The page never drives hardware itself. Everything goes through the C# host: graphs run in
`GraphRunner`, gauges are written by `TrcManager`, DCS-BIOS panels by `DcsBios/DcsBiosHub` (one
`DcsBiosDevice` per port).

## Pages

| Page | What it is for |
|---|---|
| Graphs | Saved graphs, the editor, the node library and the gauges a graph drives |
| Gauges | Connected gauges, who uses them, test panels, simulated disconnects, rescan |
| DCS-BIOS | Devices: a table of every COM port (and Wi-Fi panels); tick the DCS-BIOS ones, name them, bridge to DCS or feed test values, set all at once, connect all. Log: the decoded stream with hang findings. Replay: captures into a device. Test values: drive controls by hand |
| Gamepads | Live view of connected controllers |
| Log | Values written to gauges and gauge events |

A status bar on every page shows the DCS-BIOS feed, how many gauges are connected, the running
graph with a Stop button, and any DCS-BIOS panel that stopped responding.

## Finding a hung panel (was DcsBiosDebug)

1. On DCS-BIOS › Devices, switch on **Crash recording**, and/or **Record** for the panel. Fly until
   it dies. Type a note and press **Add marker** when you notice.
2. In the **log** panel on the right, red rows are findings: WRITE STALLED (firmware stopped
   reading), PORT LOST / PORT REOPENED (reset, dropped off USB, or frozen while still listed),
   device crash/boot output. Each of these also saves a crash recording (`crash-….jsonl`: DCS's
   stream from 5 s before to 2 s after, with the cockpit state from before it). None of these yet
   the panel is dead: use **Test output** (device ⋮ menu) to blink a light.
3. On **Replay**, pick the capture (crash recordings are tagged) and "All connected devices" or one
   device; click log rows and use "Selected log row" to narrow From/To; raise Speed or Passes. DCS
   does not need to run. Captures from DcsBiosDebug open with Browse.

## Working on it

```
npm install
npm run dev        # the page alone in a browser; no host, so lists stay empty
npm run lint
npx tsc -b
npm run build      # also run by the C# project's post-build step
```

## Docs

- [Structure.md](Structure.md): folders, layers, what may import what, and the eslint rules
- [HostProtocol.md](HostProtocol.md): every message between the page and the host
- [Decisions.md](Decisions.md): dated log of choices and why
- `../../CodingGuidelines.md`: the guidelines this follows (minus the Nodehex-specific parts)
