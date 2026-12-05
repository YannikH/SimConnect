# Host protocol

The page and the C# host talk in two directions. All of it is in `Adapters/WebView` (page side),
`Director.cs` and `DcsBiosInstrumentLink.cs` (host side). Types: `Schema/HostMessages.ts` and the
schemas the adapter decodes with.

## Page → host (`window.chrome.webview.postMessage`)

| Message | Data | Host does |
|---|---|---|
| PageLoaded | – | sends aircraft definitions, gauges, graph list, feed status, and the running graph |
| OutputsChanged | DCS-BIOS addresses | forwards live values for those addresses (`window.dcs.setData`) |
| RequestGraphList | – | `window.dcs.setGraphList` |
| LoadGraph | `{ name }` | `window.dcs.onGraphLoaded` |
| LoadGraphDialog | – | file dialog, then `onGraphLoaded` |
| NewGraph | – | forgets the current file, so the next Save asks where |
| SaveGraph | `{ graph }` | writes the current file (or asks), then `onGraphSaved` |
| SaveGraphDialog | `{ graph }` | save dialog, then `onGraphSaved` |
| ActivateGraph | `{ graph, name }` | runs the graph; remembers `name` across restarts |
| DeactivateGraph | – | stops, then `window.dcs.onGraphDeactivated` |
| GaugeChanged | `{ gaugeType, gaugeId, …fields }` | writes to a gauge (tests, altimeter ±1000 ft) |
| DropGauge | `{ gaugeId }` | closes the gauge as if unplugged |
| RescanGauges | – | re-enumerates gauges, then `window.trc.setGauges` |
| DcsBiosHello | – | DCS-BIOS page start-up: setup, ports, state, captures, recent log rows |
| DcsBiosListPorts | – | `window.dcsBios.setPorts` |
| DcsBiosAddDevice / RemoveDevice | `{ id, kind }` / `{ id }` | the network target; COM ports are listed automatically (remove only forgets unplugged ones) |
| DcsBiosUpdateDevice | `{ id, dcsBios?, baud?, dtr?, rts?, mode?, autoConnect?, record? }` | unmarking disconnects; speed/DTR/RTS changes reopen a connected port |
| DcsBiosConnectDevice / DisconnectDevice | `{ id }` | connects only DCS-BIOS-marked devices whose own board is on the port |
| DcsBiosRenamePort | `{ key, name }` | names the board behind a port (key: instance ID, else COM name); empty clears |
| DcsBiosMarker | `{ id \| null, text }` | note in the log and capture of one or all connected devices |
| DcsBiosPoke / Blink / StopBlink | `{ id, key, value, intervalMs? }` | test output on one device |
| DcsBiosRequestOutputs | `{ id }` | `window.dcsBios.onOutputs` |
| DcsBiosSetOptions | `{ keepAnalog?, keepCommon?, aircraft?, jsonDir?, crashRecording?, crashSecondsBefore?, crashSecondsAfter? }` | log filters, "decode as" aircraft, crash recording |
| DcsBiosClearLog / ListCaptures / OpenCaptureFolder / BrowseCapture | – | |
| DcsBiosViewCapture | `{ path, from, to }` | decodes a capture into the log |
| DcsBiosStartReplay / StopReplay | `{ id, path, from, to, speed, passes, prime, stopOnStall }` / `{ id }` | replay into a connected device; id `"*"`: every connected DCS-BIOS device |
| DcsBiosSetInteger / SetString / Reset | see `Schema/HostMessages.ts` | Test values buffer, sent to devices in "test" mode |
| WindowCommand | `{ command: "minimize" \| "toggleMaximize" \| "close" }` | the title bar's window buttons; handled in `Form1.cs`, never reaches Director |

## Host → page (`ExecuteScriptAsync`)

| Call | Payload |
|---|---|
| `window.dcs.onBiosConfig(name, data)` | one DCS-BIOS definition file |
| `window.dcs.setData(address, value)` | a live export value |
| `window.dcs.onBiosFeed({ receiving })` | on change, and on PageLoaded |
| `window.dcs.setGraphList(names)` | saved graph names |
| `window.dcs.onGraphLoaded(name, graph)` | a graph to edit |
| `window.dcs.onGraphSaved(name)` | a save finished |
| `window.dcs.onGraphActivated(name)` | on PageLoaded, when a graph is running |
| `window.dcs.onGraphDeactivated()` | after DeactivateGraph |
| `window.dcs.setNodeValues([[nodeId, slot, value]])` | values computed by the running graph |
| `window.trc.setGauges(list)` | connected gauges |
| `window.trc.onGaugeUpdate(entry)` | a value written to a gauge (currently commented out on the host) |
| `window.trc.onDebugLog(entry)` | a gauge event |
| `window.dcsBios.onState(state)` | devices and their status, DCS stream; on change, else once a second |
| `window.dcsBios.onSetup(setup)` | JSON folder, aircraft names, options, captures folder |
| `window.dcsBios.setPorts(ports)` | COM ports with USB IDs, instance IDs and names |
| `window.dcsBios.onLog(rows)` / `onLogCleared()` | decoded log rows, batched every 100 ms |
| `window.dcsBios.onCaptures(list)` / `onCapturePicked({ path })` | capture files |
| `window.dcsBios.onOutputs({ device, outputs })` | outputs a device can be test-driven with |
| `window.dcsBios.onNotice({ device, message })` | a problem to show (poke rejected, port not plugged in) |
| `window.dcsBios.onCommand(command)` | a line a device sent, with `device` |
| `window.appWindow.onState({ maximized })` | on PageLoaded and when the window is maximized or restored (from `Form1.cs`) |

## The title bar

The window has no native caption. `Form1` removes it in `WM_NCCALCSIZE` (keeping the resizable
frame, so snapping and the shadow stay) and turns on `IsNonClientRegionSupportEnabled`, so the
page's `StatusBar` can mark itself `-webkit-app-region: drag`: dragging, double-click to
maximize and the right-click system menu are then handled by Windows. Buttons inside it are
`no-drag`. A 4 px strip above the page resizes the window from its top edge.
