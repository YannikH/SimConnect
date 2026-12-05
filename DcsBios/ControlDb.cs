using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace DCSBiosTRC.DcsBios
{
    public enum OutputKind { Integer, String }

    // One output of a cockpit control, as described by the DCS-BIOS JSON reference files.
    public sealed class ControlOutput
    {
        public string Key;          // identifier + suffix, unique per module set
        public string Identifier;
        public string Description;
        public string Category;
        public string Module;
        public string ControlType;
        public OutputKind Kind;
        public int Address;
        public int Mask;
        public int Shift;
        public int MaxValue;
        public int MaxLength;

        public bool IsAnalog => Kind == OutputKind.Integer && MaxValue >= 65535;
        public bool IsCommon => Module == "CommonData";
        public bool IsMetadata => Module == "MetadataStart" || Module == "MetadataEnd";
    }

    // Loads control definitions from a DCS-BIOS doc\json folder, and knows which modules describe
    // the memory map while a given aircraft is flown (AircraftAliases.json).
    // Ported from DcsBiosDebug (Core/Controls.cs).
    public sealed class ControlDb
    {
        private readonly Dictionary<string, string[]> aliases = new Dictionary<string, string[]>(StringComparer.Ordinal);
        private readonly Dictionary<string, List<ControlOutput>> modules = new Dictionary<string, List<ControlOutput>>(StringComparer.OrdinalIgnoreCase);
        private readonly object gate = new object();

        public string JsonDir { get; }
        public bool Available { get; }

        public ControlDb(string jsonDir)
        {
            JsonDir = string.IsNullOrWhiteSpace(jsonDir) ? null : jsonDir;
            Available = JsonDir != null && Directory.Exists(JsonDir);
            if (!Available) return;

            string aliasPath = Path.Combine(JsonDir, "AircraftAliases.json");
            if (!File.Exists(aliasPath)) return;
            try
            {
                var root = JObject.Parse(File.ReadAllText(aliasPath));
                foreach (var p in root.Properties())
                {
                    if (!(p.Value is JArray list)) continue;
                    aliases[p.Name] = list.Where(e => e.Type == JTokenType.String).Select(e => e.Value<string>()).ToArray();
                }
            }
            catch (Exception ex) when (ex is JsonException || ex is IOException)
            {
                // Aliases are optional; fall back to "<aircraft>.json".
            }
        }

        /// <summary>Aircraft names DCS reports (the keys of AircraftAliases.json).</summary>
        public List<string> AircraftNames =>
            aliases.Keys.Where(k => k.Length > 0).OrderBy(k => k, StringComparer.OrdinalIgnoreCase).ToList();

        /// <summary>The JSON modules that describe the memory map while the aircraft is flown.</summary>
        public string[] ModulesFor(string aircraft)
        {
            var mods = new List<string> { "MetadataStart", "MetadataEnd" };
            if (aircraft != null && aliases.TryGetValue(aircraft, out string[] aliased))
            {
                mods.AddRange(aliased);
            }
            else
            {
                mods.Add("CommonData");
                if (!string.IsNullOrEmpty(aircraft) && JsonDir != null && File.Exists(Path.Combine(JsonDir, aircraft + ".json")))
                    mods.Add(aircraft);
            }
            return mods.Distinct().ToArray();
        }

        public List<ControlOutput> Load(IEnumerable<string> moduleNames)
        {
            var all = new List<ControlOutput>();
            foreach (string m in moduleNames)
            {
                List<ControlOutput> list;
                lock (gate)
                {
                    if (!modules.TryGetValue(m, out list))
                        modules[m] = list = LoadModule(m);
                }
                all.AddRange(list);
            }
            return all;
        }

        private List<ControlOutput> LoadModule(string module)
        {
            var list = new List<ControlOutput>();
            if (!Available) return list;
            string path = Path.Combine(JsonDir, module + ".json");
            if (!File.Exists(path)) return list;

            try
            {
                var root = JObject.Parse(File.ReadAllText(path));
                foreach (var category in root.Properties())
                {
                    if (!(category.Value is JObject controls)) continue;
                    foreach (var control in controls.Properties())
                    {
                        if (!(control.Value is JObject c) || !(c["outputs"] is JArray outputs)) continue;

                        string identifier = Str(c, "identifier") ?? control.Name;
                        string description = Str(c, "description") ?? "";
                        string controlType = Str(c, "control_type") ?? "";
                        string cat = Str(c, "category") ?? category.Name;

                        foreach (var token in outputs)
                        {
                            if (!(token is JObject o)) continue;
                            string type = Str(o, "type") ?? "";
                            if (type != "integer" && type != "string") continue;
                            list.Add(new ControlOutput
                            {
                                Key = identifier + (Str(o, "suffix") ?? ""),
                                Identifier = identifier,
                                Description = description,
                                Category = cat,
                                Module = module,
                                ControlType = controlType,
                                Kind = type == "integer" ? OutputKind.Integer : OutputKind.String,
                                Address = Int(o, "address"),
                                Mask = Int(o, "mask"),
                                Shift = Int(o, "shift_by"),
                                MaxValue = Int(o, "max_value"),
                                MaxLength = Int(o, "max_length"),
                            });
                        }
                    }
                }
            }
            catch (Exception ex) when (ex is JsonException || ex is IOException)
            {
                // A broken module file just means its controls are not named.
            }
            return list;
        }

        private static string Str(JObject e, string name) =>
            e[name] != null && e[name].Type == JTokenType.String ? e[name].Value<string>() : null;

        private static int Int(JObject e, string name) =>
            e[name] != null && e[name].Type == JTokenType.Integer ? e[name].Value<int>() : 0;

        /// <summary>Looks for a DCS-BIOS JSON folder under the current user's Saved Games (DCS, DCS.openbeta, ...).</summary>
        public static string FindJsonDir()
        {
            try
            {
                string savedGames = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Saved Games");
                if (!Directory.Exists(savedGames)) return null;
                foreach (string dir in Directory.GetDirectories(savedGames, "DCS*").OrderBy(d => d.Length))
                {
                    string json = Path.Combine(dir, "Scripts", "DCS-BIOS", "doc", "json");
                    if (Directory.Exists(json)) return json;
                }
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
            }
            return null;
        }
    }
}
