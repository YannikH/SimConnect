using System;
using System.Globalization;
using System.Runtime.InteropServices;

namespace DCSBiosTRC.DcsBios
{
    // What a board has been through since it last started: how long it has run, and how much it
    // has been sent and has sent back. Firmware that leaks memory, or whose timers or counters
    // overflow, fails after a fixed time or a fixed amount of traffic, so comparing these figures
    // across hangs tells such causes apart from random ones.
    //
    // The board's start is the time Windows last saw it arrive on USB: a native-USB board (ESP32-S2)
    // drops off USB and comes back whenever it resets, so this works even when the tool connected
    // later. The counts can only start when the tool connected; Partial says so.
    internal sealed class BoardLife
    {
        // A board that arrived just before the tool connected still counts as counted from its start.
        private static readonly TimeSpan ConnectGrace = TimeSpan.FromSeconds(10);

        private readonly object gate = new object();
        private DateTime? started;
        private DateTime countsFrom;
        private long frames, bytes, lines;

        public sealed class Snapshot
        {
            /// <summary>When the board last started (arrived on USB); null if Windows did not say.</summary>
            public DateTime? Started;
            public TimeSpan? Uptime;
            /// <summary>True when the counts began after the board started (the tool connected later).</summary>
            public bool Partial;
            public DateTime CountsFrom;
            public long Frames, Bytes, Lines;
        }

        /// <summary>The tool connected: counting starts now.</summary>
        public void Begin(DateTime? arrival, DateTime now)
        {
            lock (gate)
            {
                started = arrival;
                countsFrom = now;
                frames = bytes = lines = 0;
            }
        }

        /// <summary>Checks the board's arrival time; returns true (and restarts the counts) when it has restarted.</summary>
        public bool Update(DateTime? arrival, DateTime now)
        {
            if (arrival == null) return false; // not present right now: nothing new to learn
            lock (gate)
            {
                if (started == arrival) return false;
                bool restarted = started != null;
                started = arrival;
                if (restarted)
                {
                    countsFrom = arrival.Value;
                    frames = bytes = lines = 0;
                }
                return restarted;
            }
        }

        public void AddSent(long frameCount, long byteCount)
        {
            lock (gate)
            {
                frames += frameCount;
                bytes += byteCount;
            }
        }

        public void AddLine()
        {
            lock (gate) lines++;
        }

        public Snapshot Take(DateTime now)
        {
            lock (gate)
            {
                return new Snapshot
                {
                    Started = started,
                    Uptime = started.HasValue ? now - started.Value : (TimeSpan?)null,
                    Partial = started == null || countsFrom > started.Value + ConnectGrace,
                    CountsFrom = countsFrom,
                    Frames = frames,
                    Bytes = bytes,
                    Lines = lines,
                };
            }
        }

        public static string Duration(TimeSpan t) =>
            string.Format(CultureInfo.InvariantCulture, "{0}:{1:00}:{2:00}", (int)t.TotalHours, t.Minutes, t.Seconds);

        /// <summary>One sentence for the log, e.g. "The board had run 1:11:35 since it started at 14:02:11; since then: …".</summary>
        public static string Describe(Snapshot s, DateTime now)
        {
            string run = s.Uptime.HasValue
                ? $"The board had run {Duration(s.Uptime.Value)} since it last started at {s.Started:HH:mm:ss}"
                : "Windows did not say when the board last started";
            string since = s.Partial ? $"since the tool connected {Duration(now - s.CountsFrom)} ago" : "since its start";
            return string.Format(CultureInfo.InvariantCulture, "{0}. {1}: {2:N0} frames and {3:N0} bytes sent to it, {4:N0} switch messages from it.{5}",
                run, char.ToUpperInvariant(since[0]) + since.Substring(1), s.Frames, s.Bytes, s.Lines, Hint(s));
        }

        // Limits that common firmware bugs run into. Only a lead, never proof.
        private static string Hint(Snapshot s)
        {
            if (s.Uptime.HasValue && Math.Abs(s.Uptime.Value.TotalMinutes - 71.58) < 1.5)
                return " That is close to 71.6 minutes, when the ESP32's micros() counter wraps around.";
            if (!s.Partial)
            {
                foreach (long limit in new long[] { 32768, 65536 })
                {
                    if (Math.Abs(s.Frames - limit) < limit * 0.02)
                        return $" The frame count is close to {limit:N0}, where a 16-bit counter overflows.";
                }
            }
            return "";
        }
    }

    // Reads when Windows last saw a device arrive (DEVPKEY_Device_LastArrivalDate).
    internal static class DeviceArrival
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct DevPropKey
        {
            public Guid FmtId;
            public uint Pid;
        }

        private const int CrSuccess = 0;
        private const uint DevPropTypeFileTime = 0x10;

        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
        private static extern int CM_Locate_DevNodeW(out uint devInst, string deviceId, uint flags);

        [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
        private static extern int CM_Get_DevNode_PropertyW(uint devInst, ref DevPropKey key, out uint type, byte[] buffer, ref uint size, uint flags);

        /// <summary>The device's last arrival, local time; null when it is not present or Windows does not say.</summary>
        public static DateTime? Last(string instanceId)
        {
            if (string.IsNullOrEmpty(instanceId)) return null;
            try
            {
                // Flags 0: only devices that are present now.
                if (CM_Locate_DevNodeW(out uint devInst, instanceId, 0) != CrSuccess) return null;
                var key = new DevPropKey { FmtId = new Guid("83da6326-97a6-4088-9453-a1923f573b29"), Pid = 102 };
                var buffer = new byte[8];
                uint size = (uint)buffer.Length;
                if (CM_Get_DevNode_PropertyW(devInst, ref key, out uint type, buffer, ref size, 0) != CrSuccess) return null;
                if (type != DevPropTypeFileTime || size != 8) return null;
                return DateTime.FromFileTime(BitConverter.ToInt64(buffer, 0));
            }
            catch (Exception ex) when (ex is DllNotFoundException || ex is EntryPointNotFoundException)
            {
                return null;
            }
        }
    }
}
