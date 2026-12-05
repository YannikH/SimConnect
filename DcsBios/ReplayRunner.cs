using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;

namespace DCSBiosTRC.DcsBios
{
    // Plays the PC-to-device half of a capture back into one device with its original timing,
    // optionally restoring the cockpit state from before the chosen range first.
    // Ported from DcsBiosDebug's ReplaySession.
    internal sealed class ReplayRunner
    {
        private const double PrimeFrameInterval = 1.0 / 30;
        private const double IdleFrameInterval = 1.0 / 30;

        private readonly DcsBiosDevice device;
        private readonly ReplayOptions opt;
        private readonly ControlDb db;
        private readonly string aircraft;
        private volatile bool stop;
        private Thread thread;

        public double Position { get; private set; }
        public int Pass { get; private set; }
        public bool Finished { get; private set; }
        /// <summary>All packets sent; empty frames keep going so a late hang is still noticed.</summary>
        public bool Watching { get; private set; }
        /// <summary>Capture time at which the replay stopped because the device failed; null if it did not.</summary>
        public double? HangAt { get; private set; }

        public ReplayRunner(DcsBiosDevice device, ReplayOptions opt, ControlDb db, string aircraft)
        {
            this.device = device;
            this.opt = opt;
            this.db = db;
            this.aircraft = aircraft;
        }

        public void Start()
        {
            thread = new Thread(RunSafe) { IsBackground = true, Name = "dcsbios-replay " + device.Id };
            thread.Start();
        }

        public void Stop()
        {
            stop = true;
            if (thread != null && thread != Thread.CurrentThread) thread.Join(3000);
            device.SetSuppressDecoding(false);
        }

        public object Status() => new
        {
            file = Path.GetFileName(opt.Path),
            path = opt.Path,
            pass = Pass,
            passes = opt.Passes,
            position = Math.Round(Position, 1),
            finished = Finished,
            watching = Watching,
            hangAt = HangAt.HasValue ? Math.Round(HangAt.Value, 3) : (double?)null,
        };

        private void RunSafe()
        {
            try
            {
                Run();
            }
            catch (Exception ex)
            {
                if (!stop) device.EmitEvent($"Replay error: {ex.GetType().Name}: {ex.Message}", true);
            }
            finally
            {
                Finished = true;
                Watching = false;
                device.SetSuppressDecoding(false);
                device.ReplayChanged();
            }
        }

        private void Run()
        {
            var packets = CaptureReader.Read(opt.Path).Where(r => r.Kind == "tx" && r.Data != null && r.Data.Length > 0).ToList();
            if (packets.Count == 0)
            {
                device.EmitEvent("This capture contains no DCS-BIOS data to replay.", true);
                return;
            }

            double first = packets[0].T, last = packets[packets.Count - 1].T;
            double from = Math.Max(opt.From ?? first, first);
            double to = Math.Min(opt.To ?? last, last);
            double speed = opt.Speed > 0 ? opt.Speed : 1;
            int passes = Math.Max(opt.Passes, 1);
            var slice = packets.Where(p => p.T >= from && p.T <= to).ToList();
            if (slice.Count == 0)
            {
                device.EmitEvent(string.Format(CultureInfo.InvariantCulture,
                    "No packets between {0:F3} s and {1:F3} s (the capture runs from {2:F3} s to {3:F3} s).", from, to, first, last), true);
                return;
            }

            // The stream only carries changes, so a slice from the middle needs the state that was
            // built up before it. Reconstruct that and send it first, paced like DCS-BIOS does.
            var primeFrames = new List<byte[]>();
            if (opt.Prime && from > first)
            {
                var before = new StateDecoder(db, aircraft);
                foreach (var p in packets.TakeWhile(p => p.T < from)) before.Feed(p.Data);
                primeFrames = FrameBuilder.BuildSnapshotFrames(before.Memory, before.WrittenWords);
            }

            device.EmitEvent(string.Format(CultureInfo.InvariantCulture,
                "Replaying {0}: capture t={1:F3}..{2:F3} s, {3} packets, speed x{4:G4}, {5} pass(es)",
                Path.GetFileName(opt.Path), from, to, slice.Count, speed, passes), false, "REPLAY");

            long sentPackets = 0, sentBytes = 0;
            for (int pass = 1; pass <= passes && !stop; pass++)
            {
                Pass = pass;
                device.ReplayChanged();
                if (primeFrames.Count > 0)
                {
                    device.SetSuppressDecoding(true);
                    foreach (byte[] frame in primeFrames)
                    {
                        if (stop) return;
                        if (Failed(device.Send(frame, null), from, pass, "while restoring the starting state")) return;
                        Thread.Sleep(TimeSpan.FromSeconds(PrimeFrameInterval));
                    }
                    device.SetSuppressDecoding(false);
                    if (pass == 1)
                        device.EmitEvent($"Starting state restored: {primeFrames.Count} frames, {primeFrames.Sum(f => f.Length)} bytes", false, "REPLAY");
                }

                var clock = Stopwatch.StartNew();
                foreach (var p in slice)
                {
                    if (!WaitUntil(clock, (p.T - from) / speed)) return;
                    Position = p.T;
                    var status = device.Send(p.Data, p.T);
                    sentPackets++;
                    sentBytes += p.Data.Length;
                    if (Failed(status, p.T, pass, "")) return;
                }
            }

            if (stop) return;

            // A hang is only seen when a write times out, a few seconds after it starts, so one near
            // the end of the range would go unnoticed once the data runs out. Keep the device fed
            // with frames that change nothing, as DCS does in a quiet cockpit, until Stop replay.
            device.EmitEvent($"All {sentPackets} packets sent ({sentBytes} bytes) without a stall. Still watching for a hang by sending empty frames until Stop replay; test outputs still work.", false, "REPLAY");
            Finished = true;
            Watching = true;
            device.ReplayChanged();
            var sinceLast = Stopwatch.StartNew();
            while (!stop)
            {
                Thread.Sleep(TimeSpan.FromSeconds(IdleFrameInterval));
                if (stop) return;
                string context = string.Format(CultureInfo.InvariantCulture, "({0:F1} s after the last packet)", sinceLast.Elapsed.TotalSeconds);
                if (Failed(device.SendIdleFrame(), to, passes, context)) return;
            }
        }

        private bool Failed(WriteStatus status, double captureT, int pass, string context)
        {
            if (status == WriteStatus.Ok || !opt.StopOnStall) return false;
            string what = status == WriteStatus.Stalled
                ? "the device stopped accepting data. It is noticed when a write times out, so the hang began up to a few seconds earlier"
                : "the port is gone";
            string heard = device.LastHeardText();
            HangAt = captureT;
            device.EmitEvent(string.Format(CultureInfo.InvariantCulture,
                "REPLAY STOPPED at capture t={0:F3} s, pass {1}{2}: {3}.{4}", captureT, pass, context.Length > 0 ? " " + context : "", what,
                heard != null ? " Last message from the device: " + heard + "." : " The device sent nothing since it connected."), true);
            return true;
        }

        private bool WaitUntil(Stopwatch clock, double target)
        {
            while (!stop)
            {
                double remaining = target - clock.Elapsed.TotalSeconds;
                if (remaining <= 0) return true;
                // Sleep is only accurate to about 16 ms on Windows; spin through the last stretch.
                if (remaining > 0.02) Thread.Sleep((int)Math.Min(100, (remaining - 0.016) * 1000));
                else Thread.SpinWait(200);
            }
            return false;
        }
    }
}
