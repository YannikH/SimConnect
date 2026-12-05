using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;

namespace DCSBiosTRC.DcsBios
{
    // Tracks the DCS-BIOS memory map from the export stream and reports, per frame, which named
    // cockpit outputs changed. Not thread safe: feed it from one thread at a time.
    // Ported from DcsBiosDebug (Core/StateDecoder.cs).
    public sealed class StateDecoder
    {
        private const int AircraftNameLength = 24;

        private readonly ControlDb db;
        private readonly string forcedAircraft;
        private readonly bool[] written = new bool[0x8000];
        private readonly HashSet<int> dirty = new HashSet<int>();
        private readonly HashSet<ControlOutput> seen = new HashSet<ControlOutput>();
        private readonly Dictionary<ControlOutput, int> lastInt = new Dictionary<ControlOutput, int>();
        private readonly Dictionary<ControlOutput, string> lastStr = new Dictionary<ControlOutput, string>();
        private Dictionary<int, List<ControlOutput>> index = new Dictionary<int, List<ControlOutput>>();
        private Dictionary<string, ControlOutput> byKey = new Dictionary<string, ControlOutput>(StringComparer.OrdinalIgnoreCase);

        public byte[] Memory { get; } = new byte[0x10002];
        public ExportParser Parser { get; } = new ExportParser();
        public IReadOnlyList<ControlOutput> Outputs { get; private set; } = new List<ControlOutput>();
        public int OutputsVersion { get; private set; }
        public string Aircraft { get; private set; }

        /// <summary>When set, state is still tracked but OnChange is not raised.</summary>
        public bool Suppress { get; set; }
        public Action<ControlOutput, string> OnChange { get; set; }
        public Action<string, string[]> OnAircraft { get; set; }

        public StateDecoder(ControlDb db, string forcedAircraft)
        {
            this.db = db;
            this.forcedAircraft = string.IsNullOrWhiteSpace(forcedAircraft) ? null : forcedAircraft;
            Aircraft = this.forcedAircraft;
            Parser.OnWrite = Write;
            Parser.OnFrameEnd = FrameEnd;
            SetModules(db.ModulesFor(this.forcedAircraft));
        }

        public void Feed(byte[] data) => Parser.Feed(data);

        /// <summary>Addresses of all words the stream has written so far.</summary>
        public IEnumerable<int> WrittenWords
        {
            get
            {
                for (int i = 0; i < written.Length; i++)
                    if (written[i]) yield return i << 1;
            }
        }

        public ControlOutput Find(string key) =>
            key != null && byKey.TryGetValue(key.Trim(), out ControlOutput o) ? o : null;

        private void SetModules(string[] modules)
        {
            var outputs = db.Load(modules);
            var nextIndex = new Dictionary<int, List<ControlOutput>>();
            var nextByKey = new Dictionary<string, ControlOutput>(StringComparer.OrdinalIgnoreCase);
            foreach (var o in outputs)
            {
                if (!nextByKey.ContainsKey(o.Key)) nextByKey[o.Key] = o;
                int first = o.Address & 0xFFFE;
                int last = (o.Kind == OutputKind.String ? o.Address + Math.Max(o.MaxLength, 1) - 1 : o.Address + 1) & 0xFFFE;
                for (int w = first; w <= last; w += 2)
                {
                    if (!nextIndex.TryGetValue(w, out var list)) nextIndex[w] = list = new List<ControlOutput>();
                    list.Add(o);
                }
            }
            index = nextIndex;
            byKey = nextByKey;
            Outputs = outputs;
            OutputsVersion++;
        }

        private void Write(int address, int value)
        {
            Memory[address] = (byte)value;
            Memory[address + 1] = (byte)(value >> 8);
            Mark(address & 0xFFFE);
            if ((address & 1) != 0 && address < 0xFFFF) Mark(address + 1);
            if (dirty.Count > 16384) Evaluate(); // stream without frame ends; don't let it pile up
        }

        private void Mark(int word)
        {
            written[word >> 1] = true;
            dirty.Add(word);
        }

        private void FrameEnd()
        {
            if (forcedAircraft == null && dirty.Any(w => w < AircraftNameLength))
            {
                string name = ReadString(0, AircraftNameLength).Trim();
                if (name != Aircraft)
                {
                    Aircraft = name;
                    string[] modules = db.ModulesFor(name);
                    SetModules(modules);
                    lastInt.Clear();
                    lastStr.Clear();
                    OnAircraft?.Invoke(name, modules);
                }
            }
            Evaluate();
        }

        private void Evaluate()
        {
            if (dirty.Count == 0) return;
            foreach (int w in dirty)
            {
                if (!index.TryGetValue(w, out var list)) continue;
                foreach (var o in list) seen.Add(o);
            }
            dirty.Clear();

            foreach (var o in seen.OrderBy(o => o.Address).ThenBy(o => o.Mask))
            {
                if (o.Kind == OutputKind.Integer)
                {
                    int v = ReadInt(o);
                    lastInt.TryGetValue(o, out int previous);
                    if (v == previous) continue;
                    lastInt[o] = v;
                    if (!Suppress) OnChange?.Invoke(o, FormatInt(o, v));
                }
                else
                {
                    string s = ReadString(o.Address, o.MaxLength);
                    if (s == (lastStr.TryGetValue(o, out string previous) ? previous : "")) continue;
                    lastStr[o] = s;
                    if (!Suppress) OnChange?.Invoke(o, "\"" + s + "\"");
                }
            }
            seen.Clear();
        }

        private int ReadInt(ControlOutput o) =>
            ((Memory[o.Address] | (Memory[o.Address + 1] << 8)) & o.Mask) >> o.Shift;

        private string ReadString(int address, int maxLength)
        {
            var sb = new StringBuilder(maxLength);
            for (int i = 0; i < maxLength && address + i < 0x10000; i++)
            {
                byte b = Memory[address + i];
                if (b == 0) break;
                sb.Append(b >= 0x20 && b < 0x7F ? (char)b : '?');
            }
            return sb.ToString();
        }

        private static string FormatInt(ControlOutput o, int v) =>
            o.IsAnalog
                ? string.Format(CultureInfo.InvariantCulture, "{0} ({1:F0}%)", v, v * 100.0 / 65535)
                : v.ToString(CultureInfo.InvariantCulture);

        /// <summary>
        /// Builds a frame that sets one output to a value while keeping every other bit of the affected
        /// words as the stream last set them. Returns null and an error text if the value is not usable.
        /// </summary>
        public byte[] BuildPokeFrame(ControlOutput o, string valueText, out string error)
        {
            error = null;
            int endWord = Memory[ExportParser.FrameEndAddress] | (Memory[ExportParser.FrameEndAddress + 1] << 8);

            if (o.Kind == OutputKind.Integer)
            {
                if (!int.TryParse((valueText ?? "").Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out int v) || v < 0 || v > o.MaxValue)
                {
                    error = $"{o.Key} takes a whole number from 0 to {o.MaxValue}.";
                    return null;
                }
                int word = Memory[o.Address] | (Memory[o.Address + 1] << 8);
                word = (word & ~o.Mask) | ((v << o.Shift) & o.Mask);
                return FrameBuilder.BuildFrame(o.Address, new[] { (byte)word, (byte)(word >> 8) }, endWord);
            }

            valueText = valueText ?? "";
            int start = o.Address & 0xFFFE;
            int end = (o.Address + o.MaxLength + 1) & ~1;
            byte[] data = new byte[end - start];
            Array.Copy(Memory, start, data, 0, data.Length);
            for (int i = 0; i < o.MaxLength; i++)
            {
                char ch = i < valueText.Length ? valueText[i] : ' ';
                data[o.Address - start + i] = ch >= ' ' && ch < (char)0x7F ? (byte)ch : (byte)'?';
            }
            return FrameBuilder.BuildFrame(start, data, endWord);
        }
    }
}
