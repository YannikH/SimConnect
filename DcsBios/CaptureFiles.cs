using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace DCSBiosTRC.DcsBios
{
    // One line of a capture file. T: seconds since the capture started. Kind: "tx" (PC to device),
    // "rx" (device to PC) or "ev" (event). Src: for replays, the time of this packet in the capture
    // being replayed. Same format as DcsBiosDebug, so captures from either tool open in both.
    public sealed class CaptureRecord
    {
        public double T;
        public string Kind;
        public byte[] Data;
        public string Message;
        public bool Alert;
        public double? Src;
    }

    // Writes a capture as JSON lines, flushed per line so nothing is lost if the app dies.
    // All numbers are written culture-invariant.
    // Times are the device session's clock (seconds since it connected), so log rows and capture
    // records share one time base even when recording is switched on partway through a session.
    public sealed class CaptureWriter : IDisposable
    {
        private readonly StreamWriter writer;
        private readonly object gate = new object();
        private bool closed;

        public string Path { get; }

        /// <param name="sessionStarted">Wall-clock time of session t=0, stored as the header's "started".</param>
        public CaptureWriter(string path, IDictionary<string, string> header, DateTime sessionStarted)
        {
            Path = path;
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(path)));
            var fs = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.Read);
            writer = new StreamWriter(fs, new UTF8Encoding(false)) { AutoFlush = true };

            var hdr = new Dictionary<string, string>(header)
            {
                ["k"] = "hdr",
                ["version"] = "1",
                ["started"] = sessionStarted.ToString("o", CultureInfo.InvariantCulture),
            };
            WriteLine(JsonConvert.SerializeObject(hdr));
        }

        public void Tx(double t, byte[] data, double writeMs, double? src, WriteStatus status)
        {
            var sb = new StringBuilder(data.Length * 2 + 80);
            sb.Append("{\"t\":").Append(F(t)).Append(",\"k\":\"tx\",\"ms\":").Append(writeMs.ToString("F2", CultureInfo.InvariantCulture));
            if (src != null) sb.Append(",\"src\":").Append(F(src.Value));
            if (status != WriteStatus.Ok) sb.Append(",\"st\":\"").Append(status).Append('"');
            sb.Append(",\"hex\":\"").Append(Hex(data)).Append("\"}");
            WriteLine(sb.ToString());
        }

        public void Rx(double t, byte[] data) =>
            WriteLine("{\"t\":" + F(t) + ",\"k\":\"rx\",\"hex\":\"" + Hex(data) + "\"}");

        public void Event(double t, string message, bool alert) =>
            WriteLine("{\"t\":" + F(t) + ",\"k\":\"ev\"" + (alert ? ",\"alert\":true" : "") + ",\"msg\":" + JsonConvert.SerializeObject(message) + "}");

        private static string F(double v) => v.ToString("F6", CultureInfo.InvariantCulture);

        /// <summary>
        /// A capture path that does not exist yet: "name.jsonl", else "name-2.jsonl", ... Names carry
        /// the time to the second, and a reconnect can start a new capture within the same second.
        /// </summary>
        public static string UniquePath(string dir, string name)
        {
            string path = System.IO.Path.Combine(dir, name + ".jsonl");
            for (int n = 2; File.Exists(path); n++) path = System.IO.Path.Combine(dir, $"{name}-{n}.jsonl");
            return path;
        }

        internal static string Hex(byte[] data)
        {
            var sb = new StringBuilder(data.Length * 2);
            foreach (byte b in data) sb.Append(b.ToString("X2", CultureInfo.InvariantCulture));
            return sb.ToString();
        }

        private void WriteLine(string line)
        {
            lock (gate)
            {
                if (closed) return;
                writer.WriteLine(line);
            }
        }

        public void Dispose()
        {
            lock (gate)
            {
                if (closed) return;
                closed = true;
                writer.Dispose();
            }
        }
    }

    public static class CaptureReader
    {
        public static Dictionary<string, string> ReadHeader(string path)
        {
            var header = new Dictionary<string, string>();
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (var reader = new StreamReader(fs))
            {
                string line = reader.ReadLine();
                if (line == null) return header;
                try
                {
                    if (JToken.Parse(line) is JObject o)
                    {
                        foreach (var p in o.Properties())
                            if (p.Value.Type == JTokenType.String) header[p.Name] = p.Value.Value<string>();
                    }
                }
                catch (JsonException)
                {
                }
            }
            return header.TryGetValue("k", out string k) && k == "hdr" ? header : new Dictionary<string, string>();
        }

        /// <summary>Reads the tx/rx/ev records. Damaged lines (e.g. a cut-off last line) are skipped.</summary>
        public static IEnumerable<CaptureRecord> Read(string path)
        {
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (var reader = new StreamReader(fs))
            {
                string line;
                while ((line = reader.ReadLine()) != null)
                {
                    var rec = Parse(line);
                    if (rec != null) yield return rec;
                }
            }
        }

        private static CaptureRecord Parse(string line)
        {
            if (line.Length == 0) return null;
            try
            {
                if (!(JToken.Parse(line) is JObject e)) return null;
                string kind = e["k"]?.Value<string>();
                if (kind != "tx" && kind != "rx" && kind != "ev") return null;
                return new CaptureRecord
                {
                    T = e["t"].Value<double>(),
                    Kind = kind,
                    Data = e["hex"] != null ? FromHex(e["hex"].Value<string>() ?? "") : null,
                    Message = e["msg"]?.Value<string>(),
                    Alert = e["alert"]?.Type == JTokenType.Boolean && e["alert"].Value<bool>(),
                    Src = e["src"]?.Value<double>(),
                };
            }
            catch (Exception ex) when (ex is JsonException || ex is FormatException || ex is InvalidCastException || ex is NullReferenceException)
            {
                return null;
            }
        }

        private static byte[] FromHex(string hex)
        {
            if (hex.Length % 2 != 0) throw new FormatException("Odd hex length");
            var data = new byte[hex.Length / 2];
            for (int i = 0; i < data.Length; i++)
                data[i] = byte.Parse(hex.Substring(i * 2, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
            return data;
        }
    }
}
