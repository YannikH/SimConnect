# Structure

The UI follows the layers of `CodingGuidelines.md`, with one module, so the layer folders sit
directly under `src/`.

```
src/
  main.tsx                 composition root: adapters → StartServices → providers → AppShell
  Schema/                  zod schemas and types; index.ts is the only entry point
    Bios.ts                DCS-BIOS aircraft definitions
    Gauges.ts              gauge list, debug-log entries
    Graph.ts               node type names, graph shape, node values, feed status
    HostMessages.ts        every message the page sends to the host
    DcsBios.ts             DCS-BIOS devices, ports, log rows, captures, outputs
    Instruments.ts         Test values: commands from devices, saved values
    Gamepads.ts
  Core/                    pure functions: no React, no IO
    BiosConfigs.ts         which definitions are used and cached
    DcsBiosOutputs.ts      input kind and range per DCS-BIOS output
    DebugLog.ts            appending, filtering, table rows
    Gauges.ts              names, test fields, gauges per graph, usage text
    Graphs.ts              graph list items, when edits re-run a graph
    Instruments.ts         test values: pin / set / reset / record command
    DcsBiosDevices.ts      device status, labels (name first), available ports
    DcsBiosLog.ts          bounded log, filters, row text
    NodeLibrary.ts         what the Nodes panel lists
  Services/                state and orchestration; each service keeps a Store
    Ports/                 HostPort, GraphEnginePort, BiosConfigCachePort,
                           InstrumentSettingsPort, GamepadPort
    AppServices.ts         builds all services, then sends PageLoaded
    Graphs.ts  Gauges.ts  BiosConfigs.ts  DebugLog.ts  Instruments.ts  DcsBios.ts
  Adapters/                the only code doing IO
    WebView/               HostPort over window.chrome.webview + window.dcs/trc/dcsBios/appWindow
    Litegraph/             GraphEnginePort over litegraph, node classes, canvas colours
    Local/                 localStorage: aircraft cache, test values
    Browser/               Gamepad API
  State/                   ServicesProvider, useServices/useStore, one hook per area
  Navigation/Pages.ts      page ids and labels
  Theme/Theme.ts           MUI theme: palette (incl. surface.*), mono type variant, defaults
  Pages/                   components; one per file
    AppShell.tsx           status bar + rail + active page
    Common/                StatusBar, NavRail, PageHeader, ScrollPage, EmptyMessage, ConfirmDialog
    Graphs/ Gauges/ Gamepads/ Log/
    DcsBios/               DcsBiosPage + Devices/ Log/ Replay/ TestValues/ tabs
  Util/Store.ts            tiny observable value (domain-free)
```

## Rules

- **Pages** read and change data only through the hooks in `State`. They may call Core functions
  that return something to show (labels, filtered lists).
- **Services** call ports, never adapters. A branch on domain data goes in Core.
- **Adapters** are built once in `main.tsx`. Only `Adapters/WebView` touches the host globals,
  only `Adapters/Litegraph` imports litegraph.
- **Start-up order matters**: `WebViewHostAdapter` installs every host callback in its
  constructor; `StartServices` subscribes all services and only then sends `PageLoaded`, so
  nothing the host sends in reply is lost.
- **Styling**: MUI components with `sx`; colours from the palette (`text.secondary`,
  `surface.panel`, `alpha(theme.palette…)`), text from typography variants (`mono` for values).
  `Adapters/Litegraph/Look.ts` mirrors the palette for the canvas by hand.

## eslint (eslint.config.js)

| Files | May not import / use |
|---|---|
| `Pages/**` | Services, Adapters, litegraph, `Schema/*` files, `@emotion/styled`; no hex or `rgb()` literals, no `fontSize`, no `style=` |
| `State/**` | Adapters, Pages, litegraph, MUI |
| `Services/**` | React/MUI, litegraph, Adapters, State, Pages |
| `Core/**` | React/MUI, litegraph, Adapters, State, Pages, Services |
| `Schema/**` | React/MUI, litegraph, Core, Services, Adapters, State, Pages |
| `Adapters/**` | React/MUI, State, Pages, Core, Services other than `Services/Ports` |
| `Util/**` | anything from the app |
| everything but `Adapters/WebView` | `window.dcs`, `window.trc`, `window.dcsBios`, `window.appWindow`, `window.chrome` |

## Tests

None yet (decided for this pass, see Decisions). The layers are shaped for them: Core is pure,
services take ports, so in-memory adapters can stand in for the host and storage.

## Host side (C#)

The DCS-BIOS page's backend is `../DcsBios/` in the C# project: `DcsBiosHub` (devices, settings,
UI messages), `DcsBiosDevice` (one port: link, writer thread, capture, findings), `ReplayRunner`,
`StateDecoder` / `ExportProtocol` / `ControlDb` (ported from DcsBiosDebug), `Links` (serial with
stall/loss detection, network), `PortLister` (USB and instance IDs), `CaptureFiles` / `CaptureAnalyzer`.
