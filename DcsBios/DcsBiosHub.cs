using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using DcsBiosListener;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace DCSBiosTRC.DcsBios
{
    // Backend of the DCS-BIOS page: runs any number of devices at once (each COM port, plus the
    // network target), feeding them DCS's export stream (bridge, replacing connect-serial-port),
    // the Test values tab's values, or a replay; forwards their switch messages to DCS; and streams
    // status and the decoded log to the page. Replaces DcsBiosInstrumentLink and the WinForms
    // DcsBiosDebug tool.
    public sealed class DcsBiosHub : IDeviceHost, IDisposable
    {
        private const int DcsCommandPort = 7778;
        private const int MaxLogBatch = 3000, RecentLogRows = 3000;
        private static readonly TimeSpan TestFrameInterval = TimeSpan.FromMilliseconds(33);
        private static readonly TimeSpan TestFullFrameInterval = TimeSpan.FromSeconds(1);

        private readonly Action<string> runScript;
        private readonly Func<string> pickCaptureFile;
        private readonly HubSettingsStore store;
        private readonly HubSettings settings;
        private readonly object gate = new object();
        private readonly List<DcsBiosDevice> devices = new List<DcsBiosDevice>();
        private readonly HashSet<string> moving = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private readonly DcsBiosExportBuffer testValues = new DcsBiosExportBuffer();
        private readonly ConcurrentQueue<LogEntry> logQueue = new ConcurrentQueue<LogEntry>();
        private readonly Queue<object> recentLog = new Queue<object>();
        private readonly UdpClient commandSender = new UdpClient(AddressFamily.InterNetwork);
        private readonly IPEndPoint commandTarget = new IPEndPoint(IPAddress.Loopback, DcsCommandPort);
        private readonly Stopwatch sinceDcs = new Stopwatch();
        private readonly Timer logTimer, stateTimer, testTimer;
        private readonly CrashRecorder crash;
        private readonly GameOverlay overlay = new GameOverlay();
        private List<PortInfo> ports = new List<PortInfo>();
        private DateTime lastPortScan = DateTime.MinValue, lastTestFull = DateTime.MinValue, lastStateSent = DateTime.MinValue;
        private long nextLogId;
        private volatile bool stateDirty = true;
        private volatile bool disposed;

        public ControlDb Db { get; private set; }
        public string ForcedAircraft => string.IsNullOrEmpty(settings.Aircraft) ? null : settings.Aircraft;
        public string CaptureDir { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "SimConnect", "captures");

        /// <param name="runScript">Runs a script in the page; must be safe to call from any thread.</param>
        /// <param name="pickCaptureFile">Shows an open-file dialog on the UI thread; returns the path or null.</param>
        public DcsBiosHub(UdpListener listener, Action<string> runScript, Func<string> pickCaptureFile)
        {
            this.runScript = runScript;
            this.pickCaptureFile = pickCaptureFile;
            store = new HubSettingsStore();
            settings = store.Load();
            Db = new ControlDb(JsonDirToUse());
            crash = new CrashRecorder(() => CaptureDir, CrashSaved);
            ApplyCrashSettings();
            foreach (var config in settings.Devices) devices.Add(new DcsBiosDevice(config, this));

            listener.PacketReceived += OnDcsPacket;
            logTimer = new Timer(_ => FlushLog(), null, 100, 100);
            stateTimer = new Timer(_ => PushStateIfNeeded(), null, 250, 250);
            testTimer = new Timer(_ => SendTestFrame(), null, TestFrameInterval, TestFrameInterval);

            // Find where each device is now before connecting anything (see ConnectIfPresent).
            RefreshPorts(false);
            foreach (var device in Devices().Where(d => d.Config.AutoConnect && d.Config.IsDcsBios))
                Task.Run(() => ConnectIfPresent(device));
        }

        private string JsonDirToUse() =>
            !string.IsNullOrWhiteSpace(settings.JsonDir) && Directory.Exists(settings.JsonDir) ? settings.JsonDir : ControlDb.FindJsonDir();

        private List<DcsBiosDevice> Devices()
        {
            lock (gate) return devices.ToList();
        }

        private DcsBiosDevice Find(string id)
        {
            lock (gate) return devices.FirstOrDefault(d => string.Equals(d.Id, id, StringComparison.OrdinalIgnoreCase));
        }

        // ---- streams -----------------------------------------------------------------------------

        // One DCS-BIOS export packet from DCS, fanned out to every bridged device.
        private void OnDcsPacket(byte[] packet)
        {
            crash.Add(packet);
            bool wasIdle = !sinceDcs.IsRunning || sinceDcs.Elapsed.TotalSeconds > 3;
            sinceDcs.Restart();
            if (wasIdle) stateDirty = true;
            foreach (var device in Devices())
            {
                if (device.Connected && !device.IsNetwork && !device.ReplayActive && device.Config.Mode == DeviceModes.Bridge)
                    device.Enqueue(packet);
            }
        }

        private void SendTestFrame()
        {
            var targets = Devices().Where(d => d.Connected && !d.ReplayActive && d.Config.Mode == DeviceModes.Test).ToList();
            if (targets.Count == 0) return;
            bool full = DateTime.UtcNow - lastTestFull >= TestFullFrameInterval;
            if (!full && !testValues.HasChanges) return;
            if (full) lastTestFull = DateTime.UtcNow;
            byte[] frame = testValues.BuildFrame(full);
            foreach (var device in targets) device.Enqueue(frame);
        }

        public void InputLine(DcsBiosDevice device, string line)
        {
            if (device.Config.Mode == DeviceModes.Bridge && !device.IsNetwork && !device.ReplayActive)
            {
                try
                {
                    byte[] msg = Encoding.ASCII.GetBytes(line + "\n");
                    commandSender.Send(msg, msg.Length, commandTarget);
                }
                catch (Exception ex) when (ex is SocketException || ex is ObjectDisposedException)
                {
                }
            }

            int space = line.IndexOf(' ');
            var command = new
            {
                time = DateTime.Now.ToString("HH:mm:ss.fff"),
                device = device.Id,
                identifier = space < 0 ? line : line.Substring(0, space),
                argument = space < 0 ? "" : line.Substring(space + 1).Trim(),
            };
            Run("onCommand", command);
        }

        // ---- log -----------------------------------------------------------------------------------

        public void Log(LogEntry entry)
        {
            if (entry.Kind == "dcs" && ((entry.Analog && !settings.KeepAnalog) || (entry.Common && !settings.KeepCommon))) return;
            entry.Id = Interlocked.Increment(ref nextLogId);
            logQueue.Enqueue(entry);
        }

        private void FlushLog()
        {
            if (disposed || logQueue.IsEmpty) return;
            var batch = new List<object>();
            while (batch.Count < MaxLogBatch && logQueue.TryDequeue(out LogEntry entry)) batch.Add(entry.ToJson());
            lock (recentLog)
            {
                foreach (var row in batch) recentLog.Enqueue(row);
                while (recentLog.Count > RecentLogRows) recentLog.Dequeue();
            }
            Run("onLog", batch);
        }

        private void ClearLog()
        {
            while (logQueue.TryDequeue(out _)) { }
            lock (recentLog) recentLog.Clear();
            Run("onLogCleared", null);
        }

        // ---- state ---------------------------------------------------------------------------------

        public void Changed() => stateDirty = true;

        // A device failed: start (or add to) a crash recording of DCS's stream around it. Failures
        // during a replay are left out - the replay is what is being tested, not DCS's stream.
        public void DeviceFailed(DcsBiosDevice device, string reason)
        {
            if (device.ReplayActive) return;
            string name = NameFor(device.Config.InstanceId ?? device.Config.Port);
            string port = device.IsNetwork ? "network" : device.Config.Port;
            crash.Failure(name != null ? $"{name} ({port}): {reason}" : $"{port}: {reason}");
        }

        private void CrashSaved(string message)
        {
            Notice(null, message);
            Log(new LogEntry { Device = "crash", Wall = DateTime.Now, Kind = "info", Item = "CRASH RECORDING", Detail = message });
            SendCaptures();
        }

        private void ApplyCrashSettings()
        {
            crash.Enabled = settings.CrashRecording;
            crash.SecondsBefore = Math.Max(1, Math.Min(60, settings.CrashSecondsBefore));
            crash.SecondsAfter = Math.Max(0, Math.Min(30, settings.CrashSecondsAfter));
        }

        private void PushStateIfNeeded()
        {
            if (disposed) return;
            SendOverlay();
            // Counters change all the time; send them once a second, everything else as it happens.
            if (!stateDirty && DateTime.UtcNow - lastStateSent < TimeSpan.FromSeconds(1)) return;
            stateDirty = false;
            lastStateSent = DateTime.UtcNow;
            if (DateTime.UtcNow - lastPortScan > TimeSpan.FromSeconds(5)) RefreshPorts(false);
            SendState();
        }

        private void SendState()
        {
            var known = ports;
            double? since = sinceDcs.IsRunning ? Math.Round(sinceDcs.Elapsed.TotalSeconds, 1) : (double?)null;
            Run("onState", new
            {
                devices = Devices().Select(d => d.Status(PortOf(d.Config, known), NameFor(d.Config.InstanceId ?? d.Config.Port))),
                dcs = new { receiving = since.HasValue && since < 3, secondsSince = since },
            });
        }

        // The port a device is on now: matched by instance ID where known, else by COM name.
        private static PortInfo PortOf(DeviceConfig config, List<PortInfo> list)
        {
            if (config.Kind == "network") return null;
            if (!string.IsNullOrEmpty(config.InstanceId))
                return list.FirstOrDefault(p => string.Equals(p.InstanceId, config.InstanceId, StringComparison.OrdinalIgnoreCase));
            return list.FirstOrDefault(p => p.Name.Equals(config.Port ?? config.Id, StringComparison.OrdinalIgnoreCase));
        }

        private string NameFor(string key)
        {
            if (key == null) return null;
            lock (settings.DeviceNames) return settings.DeviceNames.TryGetValue(key, out string name) ? name : null;
        }

        // Windows renumbers COM ports now and then (another USB socket, a driver update). A device
        // whose instance ID shows up under another COM name follows it there. Devices from settings
        // saved before IDs were stored get theirs the first time their port is seen.
        private void FollowPorts(List<PortInfo> list)
        {
            bool changed = false;
            foreach (var device in Devices().Where(d => !d.IsNetwork))
            {
                var config = device.Config;
                if (string.IsNullOrEmpty(config.InstanceId))
                {
                    var here = list.FirstOrDefault(p => p.Name.Equals(config.Port, StringComparison.OrdinalIgnoreCase));
                    if (here?.InstanceId == null) continue;
                    device.SetInstanceId(here.InstanceId);
                    changed = true;
                    continue;
                }
                var match = PortOf(config, list);
                if (match == null || match.Name.Equals(config.Port, StringComparison.OrdinalIgnoreCase)) continue;
                lock (moving) if (!moving.Add(device.Id)) continue;
                string label = NameFor(config.InstanceId) ?? "The device";
                string message = $"{label} moved {config.Port} -> {match.Name}";
                if (!device.Connected)
                {
                    device.MoveTo(match.Name, message);
                    lock (moving) moving.Remove(device.Id);
                    changed = true;
                    continue;
                }
                // Reconnecting can take seconds (closing a hung port); keep it off the caller's thread.
                Task.Run(() =>
                {
                    try { device.MoveTo(match.Name, message); }
                    finally { lock (moving) moving.Remove(device.Id); }
                    Save();
                });
            }
            if (changed) Save();
        }

        // Connects only when the device's own board is on its port: after a renumber, its old COM
        // number may belong to another board now.
        private void ConnectIfPresent(DcsBiosDevice device)
        {
            if (!device.Config.IsDcsBios)
            {
                Notice(device.Id, "Mark it as a DCS-BIOS device first.");
                return;
            }
            if (!device.IsNetwork && PortOf(device.Config, ports) == null)
            {
                Notice(device.Id, $"{NameFor(device.Config.InstanceId ?? device.Config.Port) ?? device.Config.Port} is not plugged in.");
                return;
            }
            device.Connect();
        }

        private void RenamePort(string key, string name)
        {
            if (string.IsNullOrWhiteSpace(key)) return;
            lock (settings.DeviceNames)
            {
                if (string.IsNullOrWhiteSpace(name)) settings.DeviceNames.Remove(key);
                else settings.DeviceNames[key] = name.Trim();
            }
            Save();
            SendPorts();
        }

        private void SendSetup()
        {
            Run("onSetup", new
            {
                jsonDir = Db.JsonDir ?? "",
                jsonDirFound = Db.Available,
                aircraft = settings.Aircraft ?? "",
                aircraftNames = Db.AircraftNames,
                keepAnalog = settings.KeepAnalog,
                keepCommon = settings.KeepCommon,
                crashRecording = settings.CrashRecording,
                crashSecondsBefore = settings.CrashSecondsBefore,
                crashSecondsAfter = settings.CrashSecondsAfter,
                captureDir = CaptureDir,
                overlayEnabled = settings.GameOverlay,
                overlayOnlyProblems = settings.OverlayOnlyProblems,
                overlayDcsDir = DcsDir ?? "",
                overlayInstall = GameOverlay.State(DcsDir).ToString(),
            });
        }

        private void RefreshPorts(bool send)
        {
            lastPortScan = DateTime.UtcNow;
            var list = PortLister.List();
            ports = list;
            FollowPorts(list);
            SyncPortList(list);
            if (send) SendPorts();
        }

        // Every COM port Windows lists shows up as a device, so all of them can be named and marked
        // as DCS-BIOS panels. Ports found this way start as not DCS-BIOS: nothing is opened until
        // they are marked. Unmarked ports that disappear drop off the list again (names are kept).
        private void SyncPortList(List<PortInfo> list)
        {
            bool changed = false;
            var current = Devices();
            foreach (var port in list)
            {
                if (current.Any(d => !d.IsNetwork && SamePort(d.Config, port))) continue;
                var config = new DeviceConfig
                {
                    Id = UniqueId(port.Name, current),
                    Port = port.Name,
                    InstanceId = port.InstanceId,
                    DcsBios = false,
                };
                var device = new DcsBiosDevice(config, this);
                lock (gate) devices.Add(device);
                current.Add(device);
                changed = true;
            }
            foreach (var device in current.Where(d => !d.IsNetwork && !d.Config.IsDcsBios && !d.Connected && PortOf(d.Config, list) == null).ToList())
            {
                lock (gate) devices.Remove(device);
                changed = true;
            }
            if (changed) Save();
        }

        private static bool SamePort(DeviceConfig config, PortInfo port) =>
            port.InstanceId != null && config.InstanceId != null
                ? string.Equals(config.InstanceId, port.InstanceId, StringComparison.OrdinalIgnoreCase)
                : string.Equals(config.Port, port.Name, StringComparison.OrdinalIgnoreCase);

        // Device ids are fixed once given; a board that later appears on a COM name another device
        // was first seen on gets "COM7 (2)".
        private static string UniqueId(string wanted, List<DcsBiosDevice> current)
        {
            string id = wanted;
            for (int n = 2; current.Any(d => string.Equals(d.Id, id, StringComparison.OrdinalIgnoreCase)); n++) id = $"{wanted} ({n})";
            return id;
        }

        private void SendPorts()
        {
            Run("setPorts", ports.Select(p => new
            {
                name = p.Name,
                description = p.Description,
                hint = p.Hint,
                usb = p.Vid != null ? $"{p.Vid}:{p.Pid}" : "",
                key = p.Key,
                instanceId = p.InstanceId,
                stableId = p.InstanceId == null || p.StableId,
                label = NameFor(p.Key),
            }));
        }

        private void SendCaptures()
        {
            Task.Run(() =>
            {
                var list = new List<object>();
                try
                {
                    if (Directory.Exists(CaptureDir))
                    {
                        foreach (var file in new DirectoryInfo(CaptureDir).GetFiles("*.jsonl").OrderByDescending(f => f.LastWriteTime).Take(200))
                        {
                            var header = CaptureReader.ReadHeader(file.FullName);
                            header.TryGetValue("port", out string port);
                            header.TryGetValue("mode", out string mode);
                            list.Add(new { name = file.Name, path = file.FullName, size = file.Length, modified = file.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss"), port, mode });
                        }
                    }
                }
                catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
                {
                }
                Run("onCaptures", list);
            });
        }

        private void Run(string callback, object payload)
        {
            if (disposed) return;
            string json = payload == null ? "" : JsonConvert.SerializeObject(payload);
            runScript($"window.dcsBios.{callback}({json})");
        }

        private void Notice(string device, string message)
        {
            if (message != null) Run("onNotice", new { device, message });
        }

        // ---- messages from the page ------------------------------------------------------------

        /// <summary>Handles a message from the page if it belongs to the DCS-BIOS page.</summary>
        public bool TryHandleMessage(string type, JObject message)
        {
            if (type == null || !type.StartsWith("DcsBios", StringComparison.Ordinal)) return false;
            JToken data = message["data"];
            try
            {
                Handle(type, data);
            }
            catch (Exception ex) when (ex is ArgumentException || ex is NullReferenceException || ex is FormatException || ex is InvalidCastException)
            {
                Console.WriteLine($"[DCS-BIOS] Ignored invalid {type}: {ex.Message}");
            }
            return true;
        }

        private void Handle(string type, JToken data)
        {
            string id = data?["id"]?.Value<string>();
            var device = id != null ? Find(id) : null;
            switch (type)
            {
                case "DcsBiosHello":
                    SendSetup();
                    RefreshPorts(true);
                    SendState();
                    SendCaptures();
                    lock (recentLog) Run("onLog", recentLog.ToList());
                    break;
                case "DcsBiosListPorts":
                    Task.Run(() => RefreshPorts(true));
                    break;
                case "DcsBiosAddDevice":
                    AddDevice(id, data["kind"]?.Value<string>() ?? "serial");
                    break;
                case "DcsBiosRemoveDevice":
                    RemoveDevice(device);
                    break;
                case "DcsBiosRenamePort":
                    RenamePort(data["key"]?.Value<string>(), data["name"]?.Value<string>());
                    break;
                case "DcsBiosUpdateDevice":
                    if (device != null) UpdateDevice(device, data);
                    break;
                case "DcsBiosConnectDevice":
                    if (device != null) Task.Run(() => ConnectIfPresent(device));
                    lastTestFull = DateTime.MinValue;
                    break;
                case "DcsBiosDisconnectDevice":
                    if (device != null) Task.Run(() => device.Disconnect());
                    break;
                case "DcsBiosMarker":
                    foreach (var target in device != null ? new List<DcsBiosDevice> { device } : Devices().Where(d => d.Connected).ToList())
                        target.Marker(data?["text"]?.Value<string>());
                    break;
                case "DcsBiosPoke":
                    if (device != null)
                    {
                        string key = data["key"].Value<string>(), value = data["value"]?.Value<string>() ?? "";
                        Task.Run(() => Notice(device.Id, device.Poke(key, value)));
                    }
                    break;
                case "DcsBiosBlink":
                    if (device != null)
                        Notice(device.Id, device.StartBlink(data["key"].Value<string>(), data["value"]?.Value<string>() ?? "1", Math.Max(50, data["intervalMs"]?.Value<int>() ?? 500)));
                    break;
                case "DcsBiosStopBlink":
                    device?.StopBlink();
                    break;
                case "DcsBiosRequestOutputs":
                    if (device != null) Run("onOutputs", new { device = device.Id, outputs = device.OutputList() });
                    break;
                case "DcsBiosStartReplay":
                    // "*": every connected DCS-BIOS device at once, e.g. for a crash recording.
                    foreach (var target in ReplayTargets(id, device))
                        Notice(target.Id, target.StartReplay(ReadReplayOptions(data)));
                    break;
                case "DcsBiosStopReplay":
                    foreach (var target in ReplayTargets(id, device)) target.StopReplay();
                    break;
                case "DcsBiosViewCapture":
                    ViewCapture(data["path"].Value<string>(), data["from"]?.Value<double?>(), data["to"]?.Value<double?>());
                    break;
                case "DcsBiosClearLog":
                    ClearLog();
                    break;
                case "DcsBiosSetOptions":
                    SetOptions(data);
                    break;
                case "DcsBiosListCaptures":
                    SendCaptures();
                    break;
                case "DcsBiosOpenCaptureFolder":
                    Directory.CreateDirectory(CaptureDir);
                    Process.Start(new ProcessStartInfo("explorer.exe", $"\"{CaptureDir}\"") { UseShellExecute = true });
                    break;
                case "DcsBiosInstallOverlay":
                    InstallOverlay();
                    break;
                case "DcsBiosOpenHooksFolder":
                    OpenHooksFolder();
                    break;
                case "DcsBiosBrowseCapture":
                    Task.Run(() =>
                    {
                        string path = pickCaptureFile();
                        if (path != null) Run("onCapturePicked", new { path });
                    });
                    break;
                case "DcsBiosSetInteger":
                    testValues.SetInteger(data["address"].Value<int>(), data["mask"].Value<int>(), data["shiftBy"].Value<int>(), data["value"].Value<int>());
                    break;
                case "DcsBiosSetString":
                    testValues.SetString(data["address"].Value<int>(), data["maxLength"].Value<int>(), data["value"].Value<string>());
                    break;
                case "DcsBiosReset":
                    testValues.Reset();
                    break;
            }
        }

        private List<DcsBiosDevice> ReplayTargets(string id, DcsBiosDevice device) =>
            id == "*"
                ? Devices().Where(d => d.Connected && d.Config.IsDcsBios).ToList()
                : device != null ? new List<DcsBiosDevice> { device } : new List<DcsBiosDevice>();

        private static ReplayOptions ReadReplayOptions(JToken data) => new ReplayOptions
        {
            Path = data["path"].Value<string>(),
            From = data["from"]?.Value<double?>(),
            To = data["to"]?.Value<double?>(),
            Speed = data["speed"]?.Value<double>() ?? 1,
            Passes = data["passes"]?.Value<int>() ?? 1,
            Prime = data["prime"]?.Value<bool>() ?? true,
            StopOnStall = data["stopOnStall"]?.Value<bool>() ?? true,
        };

        private void AddDevice(string id, string kind)
        {
            if (string.IsNullOrWhiteSpace(id) || Find(id) != null) return;
            bool network = kind == "network";
            var info = network ? null : ports.FirstOrDefault(p => p.Name.Equals(id, StringComparison.OrdinalIgnoreCase));
            if (info?.InstanceId != null && Devices().Any(d => string.Equals(d.Config.InstanceId, info.InstanceId, StringComparison.OrdinalIgnoreCase)))
                return; // already configured under its old COM name; it follows on its own
            var config = new DeviceConfig
            {
                Id = id,
                Kind = network ? "network" : "serial",
                Port = network ? null : id,
                InstanceId = info?.InstanceId,
                Mode = network ? DeviceModes.Test : DeviceModes.Bridge,
            };
            lock (gate) devices.Add(new DcsBiosDevice(config, this));
            Save();
        }

        private void RemoveDevice(DcsBiosDevice device)
        {
            if (device == null) return;
            lock (gate) devices.Remove(device);
            Save();
            Task.Run(() => device.Dispose());
        }

        private void UpdateDevice(DcsBiosDevice device, JToken data)
        {
            var previous = device.Config;
            var next = previous.Clone();
            if (data["baud"] != null) next.Baud = data["baud"].Value<int>();
            if (data["dtr"] != null) next.Dtr = data["dtr"].Value<bool>();
            if (data["rts"] != null) next.Rts = data["rts"].Value<bool>();
            if (data["autoConnect"] != null) next.AutoConnect = data["autoConnect"].Value<bool>();
            if (data["record"] != null) next.Record = data["record"].Value<bool>();
            if (data["dcsBios"] != null) next.DcsBios = data["dcsBios"].Value<bool>();
            if (data["mode"] != null)
            {
                string mode = data["mode"].Value<string>();
                // DCS reaches network instruments itself; only test values make sense there.
                next.Mode = mode == DeviceModes.Test || device.IsNetwork ? DeviceModes.Test : DeviceModes.Bridge;
                lastTestFull = DateTime.MinValue;
            }
            device.Update(next);
            Save();

            if (!device.Connected) return;
            if (!next.IsDcsBios)
            {
                Task.Run(() => device.Disconnect());
            }
            else if (next.Baud != previous.Baud || next.Dtr != previous.Dtr || next.Rts != previous.Rts)
            {
                // Port settings only apply when the port opens: reopen it now.
                Task.Run(() =>
                {
                    device.Disconnect();
                    ConnectIfPresent(device);
                });
            }
        }

        private void SetOptions(JToken data)
        {
            if (data["keepAnalog"] != null) settings.KeepAnalog = data["keepAnalog"].Value<bool>();
            if (data["keepCommon"] != null) settings.KeepCommon = data["keepCommon"].Value<bool>();
            if (data["crashRecording"] != null) settings.CrashRecording = data["crashRecording"].Value<bool>();
            if (data["crashSecondsBefore"] != null) settings.CrashSecondsBefore = data["crashSecondsBefore"].Value<double>();
            if (data["crashSecondsAfter"] != null) settings.CrashSecondsAfter = data["crashSecondsAfter"].Value<double>();
            if (data["overlayEnabled"] != null) settings.GameOverlay = data["overlayEnabled"].Value<bool>();
            if (data["overlayOnlyProblems"] != null) settings.OverlayOnlyProblems = data["overlayOnlyProblems"].Value<bool>();
            ApplyCrashSettings();
            bool redecode = false;
            if (data["aircraft"] != null)
            {
                settings.Aircraft = data["aircraft"].Value<string>() ?? "";
                redecode = true;
            }
            if (data["jsonDir"] != null)
            {
                settings.JsonDir = data["jsonDir"].Value<string>() ?? "";
                Db = new ControlDb(JsonDirToUse());
                redecode = true;
            }
            if (redecode)
                foreach (var device in Devices()) device.ResetDecoder();
            Save();
            SendSetup();
            stateDirty = true;
        }

        private void ViewCapture(string path, double? from, double? to)
        {
            ClearLog();
            var db = Db;
            string aircraft = ForcedAircraft;
            Task.Run(() =>
            {
                string summary;
                try
                {
                    summary = File.Exists(path) ? CaptureAnalyzer.Decode(path, db, aircraft, from, to, Log) : "Capture not found: " + path;
                }
                catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
                {
                    summary = "Could not read the capture: " + ex.Message;
                }
                Log(new LogEntry { Device = "capture", Wall = DateTime.Now, Kind = "info", Item = "CAPTURE", Detail = summary });
            });
        }

        private void Save()
        {
            settings.Devices = Devices().Select(d => d.Config.Clone()).ToList();
            store.Save(settings);
            stateDirty = true;
        }

        public void Dispose()
        {
            if (disposed) return;
            Save();
            disposed = true;
            logTimer.Dispose();
            stateTimer.Dispose();
            testTimer.Dispose();
            foreach (var device in Devices()) device.Dispose();
            commandSender.Close();
            overlay.Dispose();
        }

        // ---- in-game status window ---------------------------------------------------------------

        private string DcsDir => GameOverlay.FindDcsDir(Db.JsonDir);

        private void SendOverlay()
        {
            if (!settings.GameOverlay) return;
            var known = ports;
            var shown = Devices().Where(d => d.Config.IsDcsBios && (!d.IsNetwork || d.Connected)).ToList();
            var lines = new List<GameOverlay.Line>();

            bool bridging = shown.Any(d => d.Connected && !d.IsNetwork && d.Config.Mode == DeviceModes.Bridge && !d.ReplayActive);
            if (bridging && !(sinceDcs.IsRunning && sinceDcs.Elapsed.TotalSeconds < 3))
                lines.Add(new GameOverlay.Line
                {
                    Level = "warn",
                    Text = sinceDcs.IsRunning ? $"No DCS-BIOS data for {sinceDcs.Elapsed.TotalSeconds:F0} s" : "No DCS-BIOS data yet",
                });

            foreach (var d in shown)
            {
                string name = NameFor(d.Config.InstanceId ?? d.Config.Port);
                string label = d.IsNetwork ? name ?? "Network panels" : name != null ? $"{name} ({d.Config.Port})" : d.Config.Port;
                var (level, what) = OverlayState(d, PortOf(d.Config, known) != null);
                lines.Add(new GameOverlay.Line { Level = level, Text = $"{label}: {what}" });
            }

            int problems = lines.Count(l => l.Level == "warn" || l.Level == "error");
            string title = problems == 0 ? "SimConnect panels" : $"SimConnect panels: {problems} problem{(problems == 1 ? "" : "s")}";
            overlay.Send(title, lines, settings.OverlayOnlyProblems);
        }

        // One device's state for the window, most serious first (like DeviceStatus on the page).
        // A device that is not set to connect automatically is not expected to be connected.
        private static (string Level, string What) OverlayState(DcsBiosDevice d, bool present)
        {
            string expected = d.Config.AutoConnect ? "warn" : "off";
            if (!d.Connected) return present ? (expected, "not connected") : (expected, "not plugged in");
            if (!d.PortOpen) return ("error", "port lost");
            if (d.Stalled) return ("error", "NOT RESPONDING");
            if (d.IsBehind) return ("warn", "slow, sending latest values");
            if (d.ReplayActive) return ("warn", "replaying a capture");
            return ("ok", d.Config.Mode == DeviceModes.Test ? "test values" : "OK");
        }

        private void InstallOverlay()
        {
            string dir = DcsDir;
            if (dir == null)
            {
                Notice(null, "DCS's folder in Saved Games was not found, so there is nowhere to copy the script to. Start DCS once, then try again.");
                return;
            }
            try
            {
                GameOverlay.Install(dir);
                if (!settings.GameOverlay)
                {
                    settings.GameOverlay = true;
                    Save();
                }
                Notice(null, $"Copied SimConnectStatus.lua into {GameOverlay.HooksDir(dir)}. Restart DCS to load it; the window shows top right during a flight.");
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                Notice(null, "Could not copy the script: " + ex.Message);
            }
            SendSetup();
        }

        private void OpenHooksFolder()
        {
            string dir = DcsDir;
            if (dir == null)
            {
                Notice(null, "DCS's folder in Saved Games was not found. Start DCS once, then try again.");
                return;
            }
            try
            {
                string hooks = GameOverlay.HooksDir(dir);
                Directory.CreateDirectory(hooks);
                Process.Start(new ProcessStartInfo("explorer.exe", $"\"{hooks}\"") { UseShellExecute = true });
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is System.ComponentModel.Win32Exception)
            {
                Notice(null, "Could not open the Hooks folder: " + ex.Message);
            }
        }
    }

    // What the DCS-BIOS page remembers between runs.
    public sealed class HubSettings
    {
        public List<DeviceConfig> Devices = new List<DeviceConfig>();
        public bool KeepAnalog;
        public bool KeepCommon;
        /// <summary>Aircraft to decode as; empty means detect it from the stream.</summary>
        public string Aircraft = "";
        /// <summary>DCS-BIOS JSON folder; empty means find it under Saved Games.</summary>
        public string JsonDir = "";
        /// <summary>Save DCS's stream around a device failure (see CrashRecorder).</summary>
        public bool CrashRecording;
        public double CrashSecondsBefore = 5;
        public double CrashSecondsAfter = 2;
        /// <summary>Send device states to the in-game status window (see GameOverlay).</summary>
        public bool GameOverlay;
        /// <summary>The in-game window shows only while a device has a problem.</summary>
        public bool OverlayOnlyProblems;
        /// <summary>Names people gave their ports, by PortInfo.Key (instance ID, else COM name).</summary>
        public Dictionary<string, string> DeviceNames = new Dictionary<string, string>();
    }

    // Keeps HubSettings in %LOCALAPPDATA%\DCSBiosTRC\dcsbios.json.
    public sealed class HubSettingsStore
    {
        private readonly string path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DCSBiosTRC", "dcsbios.json");
        private readonly object gate = new object();

        public HubSettings Load()
        {
            try
            {
                if (File.Exists(path))
                {
                    var loaded = JsonConvert.DeserializeObject<HubSettings>(File.ReadAllText(path));
                    if (loaded != null)
                    {
                        loaded.Devices = (loaded.Devices ?? new List<DeviceConfig>()).Where(d => !string.IsNullOrWhiteSpace(d?.Id)).ToList();
                        // Settings saved before devices followed their port: the key was the COM name.
                        foreach (var d in loaded.Devices.Where(d => d.Kind == "serial" && string.IsNullOrWhiteSpace(d.Port))) d.Port = d.Id;
                        loaded.DeviceNames = loaded.DeviceNames ?? new Dictionary<string, string>();
                        return loaded;
                    }
                }
            }
            catch (Exception ex) when (ex is IOException || ex is JsonException || ex is UnauthorizedAccessException)
            {
                Console.WriteLine($"[DCS-BIOS] Settings not readable, starting empty: {ex.Message}");
            }
            return new HubSettings();
        }

        public void Save(HubSettings settings)
        {
            lock (gate)
            {
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    File.WriteAllText(path, JsonConvert.SerializeObject(settings, Formatting.Indented));
                }
                catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
                {
                    // Settings are a convenience; never fail over them.
                }
            }
        }
    }
}
