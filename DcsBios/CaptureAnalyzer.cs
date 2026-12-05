using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;

namespace DCSBiosTRC.DcsBios
{
    // Decodes a capture file into log rows without any hardware.
    // Ported from DcsBiosDebug (Core/Sessions.cs, CaptureAnalyzer).
    public static class CaptureAnalyzer
    {
        /// <returns>A one-line summary of the capture.</returns>
        public static string Decode(string path, ControlDb db, string aircraft, double? from, double? to, Action<LogEntry> sink)
        {
            var header = CaptureReader.ReadHeader(path);
            DateTime started = header.TryGetValue("started", out string s) &&
                               DateTime.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out DateTime parsed)
                ? parsed.ToLocalTime()
                : File.GetLastWriteTime(path);

            double t = 0;
            double? src = null;
            var decoder = new StateDecoder(db, aircraft);
            decoder.OnChange = (o, value) =>
            {
                if (o.IsMetadata) return;
                sink(new LogEntry
                {
                    Device = "capture", T = t, Wall = started.AddSeconds(t), Kind = "dcs",
                    Item = o.Key, Value = value, Detail = $"{o.Category}: {o.Description}", SrcT = src,
                    Analog = o.IsAnalog, Common = o.IsCommon,
                });
            };
            decoder.OnAircraft = (name, modules) => sink(new LogEntry
            {
                Device = "capture", T = t, Wall = started.AddSeconds(t), Kind = "event", Item = "AIRCRAFT",
                Detail = $"Aircraft: {(name.Length > 0 ? name : "(none)")} - decoding with {string.Join(", ", modules)}",
            });

            var rx = new RxLineAssembler();
            long txBytes = 0, rxBytes = 0;
            int alerts = 0, markers = 0;
            double end = 0;

            void RxLines(List<string> lines, double at)
            {
                foreach (string line in lines)
                {
                    int space = line.IndexOf(' ');
                    string item = space > 0 ? line.Substring(0, space) : line;
                    var known = decoder.Find(item);
                    sink(new LogEntry
                    {
                        Device = "capture", T = at, Wall = started.AddSeconds(at), Kind = "dev", Item = item,
                        Value = space > 0 ? line.Substring(space + 1) : "",
                        Detail = known != null ? $"{known.Category}: {known.Description}" : "",
                    });
                }
            }

            foreach (var rec in CaptureReader.Read(path))
            {
                end = Math.Max(end, rec.T);
                bool inRange = (from == null || rec.T >= from) && (to == null || rec.T <= to);
                switch (rec.Kind)
                {
                    case "tx" when rec.Data != null:
                        if (to != null && rec.T > to) break;
                        t = rec.T;
                        src = rec.Src;
                        txBytes += rec.Data.Length;
                        decoder.Suppress = !inRange;
                        decoder.Feed(rec.Data);
                        break;
                    case "rx" when rec.Data != null:
                        rxBytes += rec.Data.Length;
                        var lines = rx.Feed(rec.Data);
                        if (inRange) RxLines(lines, rec.T);
                        break;
                    case "ev":
                        if (rec.Alert) alerts++;
                        bool marker = rec.Message != null && rec.Message.StartsWith("MARKER", StringComparison.Ordinal);
                        if (marker) markers++;
                        if (inRange || rec.Alert || marker)
                        {
                            sink(new LogEntry
                            {
                                Device = "capture", T = rec.T, Wall = started.AddSeconds(rec.T), Kind = "event",
                                Item = rec.Alert ? "ALERT" : marker ? "MARKER" : "EVENT", Detail = rec.Message ?? "", Alert = rec.Alert,
                            });
                        }
                        break;
                }
            }
            RxLines(rx.Flush(), end);

            header.TryGetValue("mode", out string mode);
            header.TryGetValue("port", out string port);
            return string.Format(CultureInfo.InvariantCulture,
                "{0}: {1} capture on {2}, started {3:yyyy-MM-dd HH:mm:ss}, {4:F1} s long, {5} bytes to the device, {6} bytes from it, {7} alert(s), {8} marker(s)",
                Path.GetFileName(path), mode ?? "?", port ?? "?", started, end, txBytes, rxBytes, alerts, markers);
        }
    }
}
