using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;

namespace DCSBiosTRC.DcsBios
{
    // What a device needs from the hub that owns it.
    public interface IDeviceHost
    {
        ControlDb Db { get; }
        string ForcedAircraft { get; }
        string CaptureDir { get; }
        /// <summary>Takes a log row (the hub numbers, filters and forwards it).</summary>
        void Log(LogEntry entry);
        /// <summary>A complete line the device sent, e.g. "MASTER_ARM_SW 1".</summary>
        void InputLine(DcsBiosDevice device, string line);
        /// <summary>Something the UI shows about this device changed.</summary>
        void Changed();
        /// <summary>The device failed: stopped accepting data, lost its port, or printed crash output.</summary>
        void DeviceFailed(DcsBiosDevice device, string reason);
    }

    // One DCS-BIOS device (a COM port, or the network target) and everything happening on it: the
    // link, the stream sent to it (DCS bridge, test values or a replay), what it sends back, the
    // capture file and the findings of DcsBiosDebug (stalled writes, port lost, crash output).
    // Several run side by side; each has its own writer thread so one hung device can't hold up
    // the others. Based on DcsBiosDebug's SessionBase.
    public sealed class DcsBiosDevice : IDisposable
    {
        // Packets waiting for a device, about half a second of DCS's stream. A device that falls
        // further behind is sent the latest values instead (see Enqueue), so its lights stay current
        // instead of running through a backlog, and nothing is lost.
        private const int MaxQueuedPackets = 8;
        private const int WriteTimeoutMs = 2000, SlowWriteMs = 200;
        // Slow writes are summed up at most this often; repeats of "falling behind" likewise.
        private const double SlowReportSeconds = 10, BehindReportSeconds = 30;

        // Text an ESP32 prints when it crashes or reboots. Seeing any of it on the port is a finding.
        private static readonly Regex CrashText = new Regex(
            @"Guru Meditation|Backtrace:|rst:0x|boot:0x|ESP-ROM:|abort\(\) was called|assert failed|Brownout|Rebooting\.\.\.|CORRUPT HEAP|Stack canary|waiting for download|panic",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private readonly IDeviceHost host;
        private readonly object txLock = new object();
        private readonly object rxLock = new object();
        private readonly Queue<byte[]> inject = new Queue<byte[]>();
        private readonly RxLineAssembler rxLines = new RxLineAssembler();
        private readonly System.Diagnostics.Stopwatch clock = new System.Diagnostics.Stopwatch();

        private volatile ILink link;
        private volatile CaptureWriter capture;
        private BlockingCollection<byte[]> outgoing;
        private Thread writer;
        // Replaced under txLock; read without it only by HandleRxLine (see there).
        private volatile StateDecoder decoder;
        private DateTime started;
        private volatile ReplayRunner replay;
        private Timer blinkTimer;
        private bool blinkOn;

        private double txTime, lastSourceTx = double.NegativeInfinity, stallStart;

        // Slow-write summary window; written by the writer thread only (under txLock).
        private double slowWindowStart, slowestMs;
        private int slowWrites, windowWrites;

        // The latest state of the stream meant for this device, and whether the device is behind it.
        // While behind, packets are merged into target instead of queued. Guarded by targetLock.
        private readonly object targetLock = new object();
        private MemoryImage target = new MemoryImage();
        private bool behind;
        private double behindSince, lastBehindReport = double.NegativeInfinity;
        private long mergedPackets;
        private double? txSrc;
        private long bytesTx, rxLineCount, droppedBytes;
        private volatile bool stalled;
        private double lastWriteMs;

        private sealed class Heard
        {
            public string Line;
            public double T;
        }

        private volatile Heard lastHeard;

        // The board's run time and traffic since it last started, reported at each failure.
        private readonly BoardLife life = new BoardLife();
        private long framesCounted; // decoder frames already added to life; guarded by txLock
        private static readonly object HangFileLock = new object();

        public DeviceConfig Config { get; private set; }
        public string Id => Config.Id;
        public bool IsNetwork => Config.Kind == "network";
        public bool Connected => link != null;
        public bool PortOpen => link?.IsOpen ?? false;
        /// <summary>The device stopped accepting data.</summary>
        public bool Stalled => stalled;
        /// <summary>Taking data more slowly than it arrives; gets only the latest values until it catches up.</summary>
        public bool IsBehind => Behind;
        public string LastError { get; private set; }
        /// <summary>A replay owns the device (running, or finished and waiting for Stop replay).</summary>
        public bool ReplayActive => replay != null;
        public string Aircraft { get { lock (txLock) return decoder?.Aircraft; } }

        public DcsBiosDevice(DeviceConfig config, IDeviceHost host)
        {
            Config = config.Clone();
            this.host = host;
        }

        internal double Now => clock.Elapsed.TotalSeconds;

        // ---- connection ----------------------------------------------------------------------

        /// <summary>Opens the port and starts the device's threads. Sets LastError and returns false on failure.</summary>
        public bool Connect()
        {
            if (Connected) return true;
            ILink next = IsNetwork
                ? (ILink)new NetworkLink()
                : new SerialLink(Config.Port, Config.Baud, Config.Dtr, Config.Rts, WriteTimeoutMs);
            try
            {
                next.Start();
            }
            catch (Exception ex)
            {
                next.Dispose();
                LastError = DescribeOpenError(ex);
                host.Changed();
                return false;
            }

            lock (txLock)
            {
                clock.Restart();
                started = DateTime.Now;
                decoder = NewDecoder();
                bytesTx = rxLineCount = droppedBytes = 0;
                stalled = false;
                lastSourceTx = double.NegativeInfinity;
                slowWindowStart = slowestMs = 0;
                slowWrites = windowWrites = 0;
                lastHeard = null;
                framesCounted = 0;
                inject.Clear();
            }
            lock (targetLock)
            {
                target = new MemoryImage();
                behind = false;
                lastBehindReport = double.NegativeInfinity;
            }
            if (!IsNetwork) life.Begin(BoardArrival(), DateTime.Now);
            LastError = null;
            next.DataReceived += OnRx;
            next.LinkEvent += (msg, alert) =>
            {
                EmitEvent(msg, alert);
                // A port lost while writes are already stalled is the same failure (usually RST being
                // pressed on the hung board), so it is not recorded a second time.
                if (alert && msg.StartsWith("PORT LOST", StringComparison.Ordinal))
                    host.DeviceFailed(this, stalled ? msg : msg + " " + RecordFailure("PORT LOST"));
                else
                    CheckBoardRestart();
                host.Changed();
            };
            outgoing = new BlockingCollection<byte[]>(new ConcurrentQueue<byte[]>());
            writer = new Thread(WriteLoop) { IsBackground = true, Name = "dcsbios-writer " + Id };
            writer.Start();
            link = next;
            if (Config.Record) StartCapture();

            EmitEvent($"Connected to {Describe()} - {ModeText()}", false, "CONNECTED");
            if (!host.Db.Available)
                EmitEvent("DCS-BIOS JSON folder not found: the stream is sent and recorded, but changes cannot be named.", false);
            host.Changed();
            return true;
        }

        private string DescribeOpenError(Exception ex)
        {
            if (IsNetwork && ex is System.Net.Sockets.SocketException)
                return $"Could not listen on UDP port {NetworkLink.CommandPort}: {ex.Message}";
            if (ex is UnauthorizedAccessException)
                return $"{Config.Port} is in use by another program (for example connect-serial-port.cmd or another DCS-BIOS bridge). Close it, then connect again.";
            return ex.Message;
        }

        public void Disconnect()
        {
            var closing = link;
            if (closing == null) return;
            StopBlink();
            StopReplay();
            link = null;
            outgoing?.CompleteAdding();
            writer?.Join(3000);
            closing.Dispose();
            List<string> rest;
            lock (rxLock) rest = rxLines.Flush();
            foreach (string line in rest) HandleRxLine(Now, line);
            EmitEvent("Disconnected", false, "DISCONNECTED");
            StopCapture();
            host.Changed();
        }

        private string Describe() => IsNetwork ? "network instruments (239.255.50.10:5010, commands on UDP 7778)" : $"{Config.Port} at {Config.Baud} baud";

        private string ModeText() => Config.Mode == DeviceModes.Test ? "sending test values" : "bridging DCS-BIOS";

        /// <summary>Applies changed settings. Port settings take effect on the next connect.</summary>
        public void Update(DeviceConfig next)
        {
            var previous = Config;
            Config = next.Clone();
            if (Connected && previous.Mode != next.Mode) EmitEvent($"Now {ModeText()}", false, "MODE");
            if (Connected && previous.Record != next.Record)
            {
                if (next.Record) StartCapture();
                else StopCapture();
            }
            host.Changed();
        }

        /// <summary>
        /// Follows the device to another COM port after Windows renumbered it; reconnects if it was
        /// connected. The key (Id) stays the same, so the page and the log keep tracking it.
        /// </summary>
        public void MoveTo(string port, string message)
        {
            bool wasConnected = Connected;
            if (wasConnected) Disconnect();
            var next = Config.Clone();
            next.Port = port;
            Config = next;
            EmitEvent(message, false, "MOVED");
            if (wasConnected) Connect();
            host.Changed();
        }

        /// <summary>Remembers the PnP instance ID once the port has been seen (settings from before it was stored).</summary>
        public void SetInstanceId(string instanceId)
        {
            var next = Config.Clone();
            next.InstanceId = instanceId;
            Config = next;
        }

        /// <summary>Starts decoding afresh, e.g. after "decode as" aircraft changed.</summary>
        public void ResetDecoder()
        {
            lock (txLock)
            {
                if (decoder != null) decoder = NewDecoder();
            }
        }

        private StateDecoder NewDecoder() =>
            new StateDecoder(host.Db, host.ForcedAircraft)
            {
                OnChange = OnDecodedChange,
                OnAircraft = (name, modules) =>
                {
                    EmitEvent($"Aircraft: {(name.Length > 0 ? name : "(none)")} - decoding with {string.Join(", ", modules)}", false, "AIRCRAFT");
                    host.Changed();
                },
            };

        // ---- capture ---------------------------------------------------------------------------

        private void StartCapture()
        {
            if (capture != null || !Connected) return;
            var header = new Dictionary<string, string>
            {
                ["mode"] = Config.Mode,
                ["app"] = "SimConnect",
                ["port"] = Config.Port ?? Id,
                ["baud"] = Config.Baud.ToString(CultureInfo.InvariantCulture),
                ["dtr"] = Config.Dtr ? "on" : "off",
                ["rts"] = Config.Rts ? "on" : "off",
                ["aircraft"] = host.ForcedAircraft ?? "(auto)",
                ["jsonDir"] = host.Db.JsonDir ?? "(none)",
                ["os"] = Environment.OSVersion.VersionString,
            };
            if (!IsNetwork)
            {
                var info = PortLister.List().FirstOrDefault(p => p.Name.Equals(Config.Port, StringComparison.OrdinalIgnoreCase));
                if (info != null) header["portInfo"] = info.ToString();
            }
            string safeId = string.Concat((Config.Port ?? Id).Split(Path.GetInvalidFileNameChars()));
            string file = CaptureWriter.UniquePath(host.CaptureDir, $"{safeId}-{DateTime.Now:yyyyMMdd-HHmmss}");
            try
            {
                capture = new CaptureWriter(file, header, started);
                EmitEvent("Recording to " + file, false, "RECORDING");
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                EmitEvent("Could not start recording: " + ex.Message, true);
            }
        }

        private void StopCapture()
        {
            var closing = capture;
            if (closing == null) return;
            closing.Event(Now, "Recording stopped", false);
            capture = null;
            closing.Dispose();
        }

        // ---- sending ---------------------------------------------------------------------------

        /// <summary>
        /// Queues stream data (DCS packets, test frames) for the writer thread. Never blocks. A device
        /// that has fallen behind gets no more packets: they are merged into the latest state, and the
        /// writer sends it only the values that differ from what it already has (see CatchUp).
        /// </summary>
        public void Enqueue(byte[] data)
        {
            var queue = outgoing;
            if (queue == null || queue.IsAddingCompleted) return;
            bool report = false;
            lock (targetLock)
            {
                target.Feed(data);
                if (behind)
                {
                    mergedPackets++;
                    return;
                }
                if (queue.Count < MaxQueuedPackets)
                {
                    try { queue.Add(data); } catch (InvalidOperationException) { /* disconnecting */ }
                    return;
                }
                // This packet is already in target; the writer will send it as part of the difference.
                behind = true;
                behindSince = Now;
                mergedPackets = 1;
                report = behindSince - lastBehindReport >= BehindReportSeconds;
                if (report) lastBehindReport = behindSince;
            }
            if (report)
                EmitEvent($"Falling behind: {Id} takes data more slowly than it arrives. Instead of a growing backlog it now gets only the latest values, merged, so its lights stay current and nothing is lost. (Repeats are reported at most every {BehindReportSeconds:0} s.)", true, "BEHIND");
        }

        private void WriteLoop()
        {
            var queue = outgoing;
            try
            {
                while (!queue.IsCompleted)
                {
                    if (queue.TryTake(out byte[] data, 50)) Send(data, null);
                    else if (Behind) CatchUp();
                }
            }
            catch (Exception ex)
            {
                EmitEvent($"Writer stopped: {ex.GetType().Name}: {ex.Message}", true);
            }
        }

        private bool Behind
        {
            get { lock (targetLock) return behind; }
        }

        // Sends the device the values it is missing, merged into as few frames as possible. Once it
        // has everything, it goes back to getting DCS's packets as they come.
        private void CatchUp()
        {
            List<byte[]> frames;
            double lasted = 0;
            long merged = 0;
            lock (targetLock)
            {
                lock (txLock) frames = decoder == null ? new List<byte[]>() : target.FramesToUpdate(decoder.Memory);
                if (frames.Count == 0)
                {
                    behind = false;
                    lasted = Now - behindSince;
                    merged = mergedPackets;
                }
            }
            if (frames.Count == 0)
            {
                if (lasted >= 2)
                    EmitEvent(string.Format(CultureInfo.InvariantCulture, "Caught up after {0:F1} s: {1} packets from DCS were merged into the latest values.", lasted, merged), false, "BEHIND");
                return;
            }
            foreach (byte[] frame in frames) Send(frame, null);
        }

        /// <summary>Sends stream data now, records it and feeds the decoder.</summary>
        internal WriteStatus Send(byte[] data, double? srcT)
        {
            lock (txLock)
            {
                var status = WriteLocked(data, srcT);
                lastSourceTx = Now;
                while (inject.Count > 0 && decoder.Parser.AtFrameBoundary)
                    WriteLocked(inject.Dequeue(), null);
                return status;
            }
        }

        /// <summary>Sends a frame that changes nothing but the update counter, as DCS does when no control changed.</summary>
        internal WriteStatus SendIdleFrame()
        {
            lock (txLock)
            {
                if (decoder == null) return WriteStatus.NoPort;
                // The update counter (low byte) steps on; the high byte stays 0 so it can never run
                // into the next frame's 0x55 sync bytes.
                int counter = decoder.Memory[ExportParser.FrameEndAddress];
                return Send(FrameBuilder.BuildIdleFrame((counter + 1) & 0xFF), null);
            }
        }

        // Sends an extra frame without cutting a frame of the running stream in half.
        private void Inject(byte[] frame)
        {
            lock (txLock)
            {
                bool streamIdle = Now - lastSourceTx > 0.2;
                if (streamIdle || decoder.Parser.AtFrameBoundary) WriteLocked(frame, null);
                else inject.Enqueue(frame);
            }
        }

        private WriteStatus WriteLocked(byte[] data, double? srcT)
        {
            var current = link;
            if (current == null || decoder == null) return WriteStatus.NoPort;
            double t = Now;
            var result = current.Write(data);
            capture?.Tx(t, data, result.Ms, srcT, result.Status);
            Interlocked.Add(ref bytesTx, data.Length);
            lastWriteMs = result.Ms;

            txTime = t;
            txSrc = srcT;
            decoder.Feed(data);
            long framesSeen = decoder.Parser.FramesSeen;
            if (result.Status == WriteStatus.Ok) life.AddSent(framesSeen - framesCounted, data.Length);
            framesCounted = framesSeen;

            string at = srcT != null ? string.Format(CultureInfo.InvariantCulture, " (capture t={0:F3} s)", srcT) : "";
            switch (result.Status)
            {
                case WriteStatus.Stalled:
                    Interlocked.Add(ref droppedBytes, data.Length);
                    if (!stalled)
                    {
                        stalled = true;
                        stallStart = t;
                        EmitEvent(string.Format(CultureInfo.InvariantCulture,
                            "WRITE STALLED{0}: the device stopped accepting data (a {1}-byte write blocked for {2:F0} ms). The firmware is no longer reading its serial port.",
                            at, data.Length, result.Ms), true);
                        host.Changed();
                        host.DeviceFailed(this, "WRITE STALLED: stopped accepting data. " + RecordFailure("WRITE STALLED"));
                    }
                    break;
                case WriteStatus.NoPort:
                    Interlocked.Add(ref droppedBytes, data.Length);
                    break;
                default:
                    if (stalled)
                    {
                        stalled = false;
                        EmitEvent(string.Format(CultureInfo.InvariantCulture, "WRITE RECOVERED{0} after {1:F1} s: the device accepts data again.", at, t - stallStart), true);
                        host.Changed();
                    }
                    else
                    {
                        CountWrite(t, result.Ms);
                    }
                    break;
            }
            return result.Status;
        }

        // Sums up slow writes every SlowReportSeconds instead of a log row per write.
        private void CountWrite(double t, double ms)
        {
            windowWrites++;
            if (ms > SlowWriteMs)
            {
                slowWrites++;
                slowestMs = Math.Max(slowestMs, ms);
            }
            if (t - slowWindowStart < SlowReportSeconds) return;
            if (slowWrites > 0)
                EmitEvent(string.Format(CultureInfo.InvariantCulture,
                    "Slow writes: {0} of {1} writes in the last {2:F0} s took over {3} ms (slowest {4:F0} ms); the device is slow to take data.",
                    slowWrites, windowWrites, t - slowWindowStart, SlowWriteMs, slowestMs), false, "SLOW");
            slowWindowStart = t;
            slowWrites = windowWrites = 0;
            slowestMs = 0;
        }

        private void OnDecodedChange(ControlOutput o, string value)
        {
            if (o.IsMetadata) return;
            host.Log(new LogEntry
            {
                Device = Id,
                T = txTime,
                Wall = started.AddSeconds(txTime),
                Kind = "dcs",
                Item = o.Key,
                Value = value,
                Detail = $"{o.Category}: {o.Description}",
                SrcT = txSrc,
                Analog = o.IsAnalog,
                Common = o.IsCommon,
            });
        }

        // ---- receiving -------------------------------------------------------------------------

        private void OnRx(byte[] data)
        {
            double t = Now;
            capture?.Rx(t, data);
            List<string> lines;
            lock (rxLock) lines = rxLines.Feed(data);
            foreach (string line in lines) HandleRxLine(t, line);
        }

        private void HandleRxLine(double t, string line)
        {
            Interlocked.Increment(ref rxLineCount);
            if (CrashText.IsMatch(line))
            {
                EmitEvent("Device crash/boot output: " + line, true);
                host.DeviceFailed(this, "crash/boot output: " + line + " " + RecordFailure("CRASH OUTPUT"));
                return;
            }

            // Normal DCS-BIOS input message: "IDENTIFIER ARGUMENT". It goes to DCS first, before any
            // bookkeeping: this runs on the serial reader thread, and a switch should not wait.
            host.InputLine(this, line);
            lastHeard = new Heard { Line = line, T = t };
            life.AddLine();
            int space = line.IndexOf(' ');
            string item = space > 0 ? line.Substring(0, space) : line;
            // Looked up without txLock: the writer holds that lock through every serial write, and
            // against a slow device a write can block for hundreds of milliseconds (up to the 2 s
            // write timeout), which would hold up the reader and every switch behind it. Find only
            // reads a dictionary the decoder replaces whole, never changes, so this is safe.
            ControlOutput known = decoder?.Find(item);
            host.Log(new LogEntry
            {
                Device = Id,
                T = t,
                Wall = started.AddSeconds(t),
                Kind = "dev",
                Item = item,
                Value = space > 0 ? line.Substring(space + 1) : "",
                Detail = known != null ? $"{known.Category}: {known.Description}" : "",
            });
        }

        // ---- board life ------------------------------------------------------------------------

        private DateTime? BoardArrival()
        {
            if (IsNetwork) return null;
            string instance = Config.InstanceId
                ?? PortLister.List().FirstOrDefault(p => string.Equals(p.Name, Config.Port, StringComparison.OrdinalIgnoreCase))?.InstanceId;
            return DeviceArrival.Last(instance);
        }

        // A reset board drops off USB and comes back; once it is back, its run time and counts start again.
        private void CheckBoardRestart()
        {
            if (IsNetwork) return;
            DateTime? arrival = BoardArrival();
            if (life.Update(arrival, DateTime.Now))
                EmitEvent($"BOARD STARTED at {arrival:HH:mm:ss} (it came back on USB): its run time and counts start again.", false, "BOARD");
        }

        // Logs how long the board ran and how much traffic it had when it failed, and adds a row to
        // hangs.csv, so failures can be compared across sessions. Returns the sentence it logged.
        private string RecordFailure(string what)
        {
            if (IsNetwork) return "";
            DateTime now = DateTime.Now;
            var s = life.Take(now);
            string text = BoardLife.Describe(s, now);
            EmitEvent(text, true, "BOARD");
            AppendHangRow(what, s, now);
            return text;
        }

        private void AppendHangRow(string what, BoardLife.Snapshot s, DateTime now)
        {
            string Csv(object v)
            {
                string text = Convert.ToString(v, CultureInfo.InvariantCulture) ?? "";
                return text.IndexOfAny(new[] { ',', '"', '\n' }) >= 0 ? "\"" + text.Replace("\"", "\"\"") + "\"" : text;
            }

            var h = lastHeard;
            object[] row =
            {
                now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture), Id, Config.Port, what,
                s.Started?.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) ?? "",
                s.Uptime.HasValue ? Math.Round(s.Uptime.Value.TotalMinutes, 2) : (object)"",
                s.Partial ? "since connect" : "since start",
                Math.Round((now - s.CountsFrom).TotalMinutes, 2), s.Frames, s.Bytes, s.Lines,
                ReplayActive ? "replay" : Config.Mode, Aircraft ?? "", h?.Line ?? "",
                h != null ? Math.Round(Now - h.T, 1) : (object)"",
            };
            try
            {
                string path = Path.Combine(host.CaptureDir, "hangs.csv");
                lock (HangFileLock)
                {
                    Directory.CreateDirectory(host.CaptureDir);
                    if (!File.Exists(path))
                        File.AppendAllText(path, "time,device,port,failure,board_started,board_minutes,counts,counted_minutes,frames,bytes_to_board,switch_messages,activity,aircraft,last_message,last_message_s_before\r\n");
                    File.AppendAllText(path, string.Join(",", row.Select(Csv)) + "\r\n");
                }
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                EmitEvent("Could not add the failure to hangs.csv: " + ex.Message, false);
            }
        }

        private object BoardStatus()
        {
            if (IsNetwork) return null;
            DateTime now = DateTime.Now;
            var s = life.Take(now);
            return new
            {
                startedAt = s.Started?.ToString("HH:mm:ss", CultureInfo.InvariantCulture),
                uptimeS = s.Uptime.HasValue ? Math.Round(s.Uptime.Value.TotalSeconds) : (double?)null,
                partial = s.Partial,
                countedS = Math.Round((now - s.CountsFrom).TotalSeconds),
                frames = s.Frames,
                bytes = s.Bytes,
                lines = s.Lines,
            };
        }

        /// <summary>The device's last message and how long ago it came, for reports; null if it sent none.</summary>
        internal string LastHeardText()
        {
            var h = lastHeard;
            return h == null ? null : string.Format(CultureInfo.InvariantCulture, "\"{0}\", {1:F1} s earlier", h.Line, Now - h.T);
        }

        internal void EmitEvent(string message, bool alert, string label = null)
        {
            double t = Now;
            capture?.Event(t, message, alert);
            host.Log(new LogEntry
            {
                Device = Id,
                T = t,
                Wall = started.AddSeconds(t),
                Kind = "event",
                Item = label ?? (alert ? "ALERT" : "EVENT"),
                Detail = message,
                Alert = alert,
            });
        }

        /// <summary>Drops a note into the log and capture, e.g. "panel is dead now".</summary>
        public void Marker(string text)
        {
            if (!Connected) return;
            EmitEvent("MARKER" + (string.IsNullOrWhiteSpace(text) ? "" : ": " + text.Trim()), false, "MARKER");
        }

        // ---- test output -----------------------------------------------------------------------

        /// <summary>Sets one cockpit output on the device (e.g. a light) regardless of the stream. Returns an error text or null.</summary>
        public string Poke(string key, string value, bool logIt = true)
        {
            if (!Connected) return "Connect the device first.";
            byte[] frame;
            ControlOutput output;
            lock (txLock)
            {
                output = decoder.Find(key);
                if (output == null)
                    return $"Unknown control '{key}'. Controls are known once the aircraft is detected, or when \"Decode as\" names an aircraft.";
                frame = decoder.BuildPokeFrame(output, value, out string error);
                if (frame == null) return error;
            }
            if (logIt) EmitEvent($"Test output sent: {output.Key} = {value}", false, "TEST");
            Inject(frame);
            return null;
        }

        /// <summary>Toggles an output between 0 (or empty) and value, to prove the firmware still reacts.</summary>
        public string StartBlink(string key, string value, int intervalMs)
        {
            StopBlink();
            string error = Poke(key, value, false);
            if (error != null) return error;
            bool isText;
            lock (txLock) isText = decoder.Find(key)?.Kind == OutputKind.String;
            Marker($"Blink test started: {key} every {intervalMs} ms");
            blinkOn = true;
            blinkTimer = new Timer(_ =>
            {
                blinkOn = !blinkOn;
                Poke(key, blinkOn ? value : isText ? "" : "0", false);
            }, null, intervalMs, intervalMs);
            BlinkKey = key;
            host.Changed();
            return null;
        }

        public string BlinkKey { get; private set; }

        public void StopBlink()
        {
            var timer = blinkTimer;
            if (timer == null) return;
            blinkTimer = null;
            timer.Dispose();
            BlinkKey = null;
            Marker("Blink test stopped");
            host.Changed();
        }

        /// <summary>The outputs the decoder knows for the current aircraft, for the test output picker.</summary>
        public List<object> OutputList()
        {
            lock (txLock)
            {
                if (decoder == null) return new List<object>();
                return decoder.Outputs
                    .Where(o => !o.IsMetadata)
                    .GroupBy(o => o.Key, StringComparer.OrdinalIgnoreCase)
                    .Select(g => g.First())
                    .OrderBy(o => o.Key, StringComparer.OrdinalIgnoreCase)
                    .Select(o => (object)new
                    {
                        key = o.Key,
                        description = o.Description,
                        category = o.Category,
                        kind = o.Kind == OutputKind.String ? "string" : "integer",
                        max = o.Kind == OutputKind.String ? o.MaxLength : o.MaxValue,
                    })
                    .ToList();
            }
        }

        // ---- replay ----------------------------------------------------------------------------

        /// <summary>Plays a capture into the device; DCS and test values are held back until StopReplay.</summary>
        public string StartReplay(ReplayOptions options)
        {
            if (!Connected) return "Connect the device first.";
            if (!File.Exists(options.Path)) return "Choose a capture file to replay.";
            StopReplay();
            replay = new ReplayRunner(this, options, host.Db, host.ForcedAircraft);
            replay.Start();
            host.Changed();
            return null;
        }

        public void StopReplay()
        {
            var running = replay;
            if (running == null) return;
            replay = null;
            running.Stop();
            EmitEvent("Replay stopped; the device gets its normal stream again.", false, "REPLAY");
            host.Changed();
        }

        internal void SetSuppressDecoding(bool suppress)
        {
            lock (txLock) decoder.Suppress = suppress;
        }

        internal void ReplayChanged() => host.Changed();

        // ---- status ----------------------------------------------------------------------------

        /// <param name="info">The port it is on now, or null when not plugged in.</param>
        /// <param name="name">The name people gave it, or null.</param>
        public object Status(PortInfo info, string name) => new
        {
            id = Id,
            kind = Config.Kind,
            port = IsNetwork ? "" : Config.Port ?? Id,
            instanceId = Config.InstanceId,
            stableId = info?.StableId ?? true,
            name,
            dcsBios = Config.IsDcsBios,
            description = IsNetwork ? "Network instruments (Wi-Fi), 239.255.50.10:5010" : info?.Description ?? "",
            hint = info?.Hint ?? "",
            present = IsNetwork || info != null,
            baud = Config.Baud,
            dtr = Config.Dtr,
            rts = Config.Rts,
            mode = Config.Mode,
            autoConnect = Config.AutoConnect,
            record = Config.Record,
            connected = Connected,
            portOpen = link?.IsOpen ?? false,
            stalled,
            behind = Behind,
            error = LastError,
            bytesTx = Interlocked.Read(ref bytesTx),
            linesRx = Interlocked.Read(ref rxLineCount),
            lastWriteMs = Math.Round(lastWriteMs, 1),
            droppedBytes = Interlocked.Read(ref droppedBytes),
            aircraft = Aircraft,
            capturePath = capture?.Path,
            blinkKey = BlinkKey,
            replay = replay?.Status(),
            board = Connected ? BoardStatus() : null,
        };

        public void Dispose() => Disconnect();
    }
}
