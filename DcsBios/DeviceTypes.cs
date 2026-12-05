using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace DCSBiosTRC.DcsBios
{
    public static class DeviceModes
    {
        /// <summary>Forward DCS's export stream to the device and its switch messages to DCS (replaces connect-serial-port).</summary>
        public const string Bridge = "bridge";
        /// <summary>Send the values set on the Test values tab instead of DCS's stream.</summary>
        public const string Test = "test";
    }

    // One configured device, as remembered between runs (dcsbios.json).
    public sealed class DeviceConfig
    {
        /// <summary>
        /// The device's key for the page and the log. Fixed when the device is added (its COM name
        /// then, or "network") and never changed, even when the port moves - see Port.
        /// </summary>
        public string Id;
        /// <summary>"serial" or "network".</summary>
        public string Kind = "serial";
        /// <summary>The COM port it is on now. Follows the device when Windows renumbers it.</summary>
        public string Port;
        /// <summary>PnP instance ID of the device (see PortInfo.InstanceId); null until first seen.</summary>
        public string InstanceId;
        /// <summary>
        /// Whether this port is a DCS-BIOS panel. Every COM port is listed, but only DCS-BIOS ones
        /// are ever opened. Null (settings saved before every port was listed) counts as yes; ports
        /// found automatically start as no.
        /// </summary>
        public bool? DcsBios;

        public bool IsDcsBios => DcsBios != false;
        public int Baud = 250000;
        public bool Dtr = true;
        public bool Rts = true;
        public string Mode = DeviceModes.Bridge;
        /// <summary>Connect when SimConnect starts.</summary>
        public bool AutoConnect;
        /// <summary>Write a capture file while connected.</summary>
        public bool Record;

        public DeviceConfig Clone() => (DeviceConfig)MemberwiseClone();
    }

    // One row of the DCS-BIOS log.
    public sealed class LogEntry
    {
        public long Id;
        /// <summary>Device id, or "capture" for rows decoded from a capture file.</summary>
        public string Device;
        /// <summary>Seconds since the device connected (or since the viewed capture started).</summary>
        public double T;
        public DateTime Wall;
        /// <summary>"dcs" (to the device), "dev" (from the device), "event" or "info".</summary>
        public string Kind;
        public string Item = "";
        public string Value = "";
        public string Detail = "";
        /// <summary>During a replay: where this packet sits in the capture being replayed.</summary>
        public double? SrcT;
        public bool Alert;
        public bool Analog;
        public bool Common;

        public object ToJson() => new
        {
            id = Id,
            device = Device,
            t = Math.Round(T, 3),
            clock = Wall.ToString("HH:mm:ss.fff", CultureInfo.InvariantCulture),
            srcT = SrcT.HasValue ? Math.Round(SrcT.Value, 3) : (double?)null,
            kind = Kind,
            item = Item,
            value = Value,
            detail = Detail,
            alert = Alert,
        };
    }

    // Turns a device's byte stream into text lines; non-printable bytes are shown as \xNN.
    public sealed class RxLineAssembler
    {
        private const int MaxLine = 256;
        private readonly List<byte> buf = new List<byte>();

        public List<string> Feed(byte[] data)
        {
            var lines = new List<string>();
            foreach (byte b in data)
            {
                if (b == (byte)'\n')
                {
                    Take(lines);
                }
                else
                {
                    buf.Add(b);
                    if (buf.Count >= MaxLine) Take(lines);
                }
            }
            return lines;
        }

        public List<string> Flush()
        {
            var lines = new List<string>();
            Take(lines);
            return lines;
        }

        private void Take(List<string> lines)
        {
            var sb = new StringBuilder(buf.Count);
            foreach (byte b in buf)
            {
                if (b == (byte)'\r') continue;
                if (b >= 0x20 && b < 0x7F) sb.Append((char)b);
                else sb.Append("\\x").Append(b.ToString("X2", CultureInfo.InvariantCulture));
            }
            buf.Clear();
            if (sb.Length > 0) lines.Add(sb.ToString());
        }
    }

    // Settings of a replay into one device.
    public sealed class ReplayOptions
    {
        public string Path;
        public double? From;
        public double? To;
        public double Speed = 1;
        public int Passes = 1;
        /// <summary>Restore the cockpit state from before From first.</summary>
        public bool Prime = true;
        public bool StopOnStall = true;
    }
}
