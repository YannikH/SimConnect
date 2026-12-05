using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Ports;
using System.Linq;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace DCSBiosTRC.DcsBios
{
    // A serial port with what Windows knows about it.
    public sealed class PortInfo
    {
        public string Name;
        public string Description = "";
        public string Vid;
        public string Pid;
        /// <summary>
        /// PnP instance ID, e.g. USB\VID_303A&amp;PID_1001\7C9EBD000000: stays with the device when
        /// its COM number changes. Null for ports outside USB/FTDIBUS or without registry access.
        /// </summary>
        public string InstanceId;
        /// <summary>
        /// True when the instance ID is the device's own USB serial number (follows the board).
        /// False when Windows made it up from the USB location (CH340 boards without a serial
        /// number): then it follows the USB socket, and two identical boards can't be told apart.
        /// </summary>
        public bool StableId;

        /// <summary>The key names and devices are stored under: the instance ID, else the COM name.</summary>
        public string Key => InstanceId ?? Name;

        /// <summary>What the USB vendor ID says about how the board is connected.</summary>
        public string Hint
        {
            get
            {
                switch (Vid?.ToUpperInvariant())
                {
                    case "303A": return "Espressif native USB (the ESP32 itself is the USB device)";
                    case "10C4": return "CP210x USB-UART bridge chip";
                    case "1A86": return "CH340/CH9102 USB-UART bridge chip";
                    case "0403": return "FTDI USB-UART bridge chip";
                    case "2341":
                    case "2A03": return "Arduino";
                    default: return "";
                }
            }
        }

        public override string ToString()
        {
            string s = Name;
            if (Description.Length > 0) s += " - " + Description;
            if (Vid != null) s += $" [{Vid}:{Pid}]";
            if (Hint.Length > 0) s += " - " + Hint;
            return s;
        }
    }

    // Lists serial ports with USB IDs and device names from the registry.
    // Ported from DcsBiosDebug (Core/Links.cs).
    public static class PortLister
    {
        private static readonly Regex VidPid = new Regex(@"VID_([0-9A-F]{4})[&+]PID_([0-9A-F]{4})", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        public static List<PortInfo> List()
        {
            var known = new Dictionary<string, PortInfo>(StringComparer.OrdinalIgnoreCase);
            foreach (string bus in new[] { "USB", "FTDIBUS" })
            {
                try
                {
                    using (var root = Registry.LocalMachine.OpenSubKey($@"SYSTEM\CurrentControlSet\Enum\{bus}"))
                    {
                        if (root == null) continue;
                        foreach (string device in root.GetSubKeyNames())
                        {
                            var m = VidPid.Match(device);
                            if (!m.Success) continue;
                            using (var deviceKey = root.OpenSubKey(device))
                            {
                                if (deviceKey == null) continue;
                                foreach (string instance in deviceKey.GetSubKeyNames())
                                {
                                    using (var instanceKey = deviceKey.OpenSubKey(instance))
                                    using (var parameters = instanceKey?.OpenSubKey("Device Parameters"))
                                    {
                                        if (!(parameters?.GetValue("PortName") is string portName)) continue;
                                        known[portName] = new PortInfo
                                        {
                                            Name = portName,
                                            Description = instanceKey?.GetValue("FriendlyName") as string ?? "",
                                            Vid = m.Groups[1].Value.ToUpperInvariant(),
                                            Pid = m.Groups[2].Value.ToUpperInvariant(),
                                            InstanceId = $@"{bus}\{device}\{instance}",
                                            StableId = !instance.Contains("&"),
                                        };
                                    }
                                }
                            }
                        }
                    }
                }
                catch (Exception ex) when (ex is System.Security.SecurityException || ex is UnauthorizedAccessException || ex is IOException)
                {
                    // No registry access: ports are still listed, just without USB details.
                }
            }

            return SerialPort.GetPortNames()
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(n => int.TryParse(n.Length > 3 ? n.Substring(3) : "", out int i) ? i : int.MaxValue)
                .Select(n => known.TryGetValue(n, out PortInfo info) ? info : new PortInfo { Name = n })
                .ToList();
        }
    }
}
