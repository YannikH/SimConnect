using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;

namespace DCSBiosTRC.DcsBios
{
    // Flight recorder for DCS's export stream. Keeps the last few seconds of packets from DCS, plus
    // the full cockpit state from just before them; when a device fails, writes that, and the next
    // couple of seconds, to one capture file. Replaying the file into every device recreates what
    // they all received around the failure, starting state included (the stream only carries
    // changes, so a short clip without it would replay into blank panels).
    public sealed class CrashRecorder
    {
        private sealed class Packet
        {
            public double T;
            public byte[] Data;
        }

        private sealed class Pending
        {
            public double Start;
            public List<byte[]> StartingState;
            public List<Packet> Packets;
            public List<(double T, string Text)> Failures = new List<(double, string)>();
        }

        private readonly Stopwatch clock = Stopwatch.StartNew();
        private readonly object gate = new object();
        private readonly Queue<Packet> ring = new Queue<Packet>();
        private readonly MemoryImage before = new MemoryImage();
        private readonly Func<string> captureDir;
        private readonly Action<string> saved;
        private Pending pending;
        private Timer writeTimer;

        public bool Enabled { get; set; }
        public double SecondsBefore { get; set; } = 5;
        public double SecondsAfter { get; set; } = 2;

        /// <param name="captureDir">Where crash recordings go.</param>
        /// <param name="saved">Called with a one-line message once a recording is written (or could not be).</param>
        public CrashRecorder(Func<string> captureDir, Action<string> saved)
        {
            this.captureDir = captureDir;
            this.saved = saved;
        }

        private double Now => clock.Elapsed.TotalSeconds;

        /// <summary>One packet from DCS. Cheap: called for every packet, from the UDP thread.</summary>
        public void Add(byte[] packet)
        {
            lock (gate)
            {
                double t = Now;
                ring.Enqueue(new Packet { T = t, Data = packet });
                // Packets leaving the window become part of the starting state.
                while (ring.Count > 0 && ring.Peek().T < t - SecondsBefore) before.Feed(ring.Dequeue().Data);
                pending?.Packets.Add(new Packet { T = t, Data = packet });
            }
        }

        /// <summary>A device failed. Starts a recording, or adds to the one being collected.</summary>
        public void Failure(string what)
        {
            if (!Enabled) return;
            lock (gate)
            {
                double t = Now;
                if (pending == null)
                {
                    pending = new Pending
                    {
                        Start = ring.Count > 0 ? ring.Peek().T : t,
                        StartingState = before.SnapshotFrames(),
                        Packets = ring.ToList(),
                    };
                    // Kept in a field: an unreferenced Timer can be collected before it fires.
                    writeTimer = new Timer(_ => Write(), null, TimeSpan.FromSeconds(SecondsAfter), Timeout.InfiniteTimeSpan);
                }
                pending.Failures.Add((t, what));
            }
        }

        private void Write()
        {
            Pending done;
            lock (gate)
            {
                done = pending;
                pending = null;
                writeTimer?.Dispose();
                writeTimer = null;
            }
            if (done == null) return;
            if (done.Packets.Count == 0)
            {
                saved($"A device failed, but no DCS-BIOS data arrived in the {SecondsBefore:0.#} s before it, so there is nothing to record.");
                return;
            }

            string dir = captureDir();
            Directory.CreateDirectory(dir);
            string path = CaptureWriter.UniquePath(dir, $"crash-{DateTime.Now:yyyyMMdd-HHmmss}");
            var header = new Dictionary<string, string>
            {
                ["mode"] = "crash",
                ["app"] = "SimConnect",
                ["port"] = "all devices",
                ["failures"] = string.Join(" | ", done.Failures.Select(f => f.Text)),
                ["before"] = SecondsBefore.ToString(CultureInfo.InvariantCulture),
                ["after"] = SecondsAfter.ToString(CultureInfo.InvariantCulture),
                ["os"] = Environment.OSVersion.VersionString,
            };
            try
            {
                double started = done.Start;
                using (var writer = new CaptureWriter(path, header, DateTime.Now.AddSeconds(started - Now)))
                {
                    writer.Event(0, $"Crash recording: starting state ({done.StartingState.Count} frames), then {done.Packets.Count} packets from DCS", false);
                    foreach (byte[] frame in done.StartingState) writer.Tx(0, frame, 0, null, WriteStatus.Ok);
                    var events = new Queue<(double T, string Text)>(done.Failures.OrderBy(f => f.T));
                    foreach (var p in done.Packets)
                    {
                        while (events.Count > 0 && events.Peek().T <= p.T)
                        {
                            var e = events.Dequeue();
                            writer.Event(e.T - started, "CRASH: " + e.Text, true);
                        }
                        writer.Tx(p.T - started, p.Data, 0, null, WriteStatus.Ok);
                    }
                    foreach (var e in events) writer.Event(e.T - started, "CRASH: " + e.Text, true);
                }
                saved($"Crash recording saved: {Path.GetFileName(path)} ({done.Failures.Count} failure(s)). Replay it into all devices on the Replay tab.");
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                saved("Could not save the crash recording: " + ex.Message);
            }
        }
    }

    // The DCS-BIOS memory map as built up from a stream, without names: enough to re-send the
    // state it holds as complete frames.
    internal sealed class MemoryImage
    {
        private readonly byte[] memory = new byte[0x10002];
        private readonly bool[] written = new bool[0x8000];
        private readonly ExportParser parser = new ExportParser();

        public MemoryImage()
        {
            parser.OnWrite = (address, value) =>
            {
                memory[address] = (byte)value;
                memory[address + 1] = (byte)(value >> 8);
                written[(address & 0xFFFE) >> 1] = true;
            };
        }

        public void Feed(byte[] data) => parser.Feed(data);

        public List<byte[]> SnapshotFrames()
        {
            var words = new List<int>();
            for (int i = 0; i < written.Length; i++)
                if (written[i]) words.Add(i << 1);
            return words.Count == 0 ? new List<byte[]>() : FrameBuilder.BuildSnapshotFrames((byte[])memory.Clone(), words);
        }

        /// <summary>
        /// Frames that bring a receiver whose memory is <paramref name="current"/> up to this image:
        /// only the words that differ. Empty when the receiver already has everything.
        /// </summary>
        public List<byte[]> FramesToUpdate(byte[] current)
        {
            var words = new List<int>();
            for (int i = 0; i < written.Length; i++)
            {
                int a = i << 1;
                if (written[i] && a != ExportParser.FrameEndAddress && (memory[a] != current[a] || memory[a + 1] != current[a + 1]))
                    words.Add(a);
            }
            return words.Count == 0 ? new List<byte[]>() : FrameBuilder.BuildSnapshotFrames((byte[])memory.Clone(), words);
        }
    }
}
