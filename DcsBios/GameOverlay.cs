using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;

namespace DCSBiosTRC.DcsBios
{
    // The in-game status window. A hook script in DCS (Saved Games\DCS\Scripts\Hooks\
    // SimConnectStatus.lua) opens a small window drawn by DCS itself, so it shows in exclusive
    // fullscreen too, and displays the device states this class sends it over UDP on localhost.
    // Also installs that script and its dialog file, both embedded in this program.
    public sealed class GameOverlay : IDisposable
    {
        public const int Port = 7795;
        // Raise when the Lua or dialog file changes, so an installed older copy shows as outdated.
        private const string Version = "1";
        private const string HookFile = "SimConnectStatus.lua", DialogFile = "SimConnectStatus.dlg";
        // The script treats SimConnect as gone after 5 s of silence, so repeat well within that.
        private static readonly TimeSpan RepeatEvery = TimeSpan.FromSeconds(1);

        private readonly UdpClient udp = new UdpClient(AddressFamily.InterNetwork);
        private readonly IPEndPoint target = new IPEndPoint(IPAddress.Loopback, Port);
        private string lastText;
        private DateTime lastSent = DateTime.MinValue;

        public sealed class Line
        {
            /// <summary>"ok", "warn", "error" or "off".</summary>
            public string Level;
            public string Text;
        }

        public enum InstallState { NoDcsFolder, NotInstalled, Outdated, Current }

        /// <summary>Sends the status when it changed, and otherwise once a second so the window knows SimConnect still runs.</summary>
        public void Send(string title, IEnumerable<Line> lines, bool onlyProblems)
        {
            var sb = new StringBuilder("SIMCONNECT 1\n");
            sb.Append(onlyProblems ? "only problems\n" : "all\n");
            sb.Append("title ").Append(OneLine(title)).Append('\n');
            foreach (var line in lines) sb.Append("line ").Append(line.Level).Append('\t').Append(OneLine(line.Text)).Append('\n');
            string text = sb.ToString();

            DateTime now = DateTime.UtcNow;
            if (text == lastText && now - lastSent < RepeatEvery) return;
            lastText = text;
            lastSent = now;
            byte[] bytes = Encoding.UTF8.GetBytes(text);
            try
            {
                udp.Send(bytes, bytes.Length, target);
            }
            catch (SocketException)
            {
                // Nothing listens until DCS runs with the script; UDP does not care, but be safe.
            }
        }

        private static string OneLine(string s) => (s ?? "").Replace('\n', ' ').Replace('\r', ' ').Replace('\t', ' ');

        // ---- installing ------------------------------------------------------------------------

        /// <summary>
        /// DCS's folder in Saved Games (…\Saved Games\DCS, or DCS.openbeta), where Scripts\Hooks lives.
        /// The one holding the DCS-BIOS JSON folder in use wins; null when there is none.
        /// </summary>
        public static string FindDcsDir(string jsonDir)
        {
            try
            {
                // <DCS dir>\Scripts\DCS-BIOS\doc\json
                var json = string.IsNullOrEmpty(jsonDir) ? null : new DirectoryInfo(jsonDir);
                var scripts = json?.Parent?.Parent?.Parent;
                if (scripts != null && scripts.Name.Equals("Scripts", StringComparison.OrdinalIgnoreCase) && scripts.Parent != null && scripts.Parent.Exists)
                    return scripts.Parent.FullName;

                string savedGames = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Saved Games");
                if (!Directory.Exists(savedGames)) return null;
                return Directory.GetDirectories(savedGames, "DCS*")
                    .Where(d => Directory.Exists(Path.Combine(d, "Config")) || Directory.Exists(Path.Combine(d, "Scripts")))
                    .OrderBy(d => d.Length)
                    .FirstOrDefault();
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is ArgumentException)
            {
                return null;
            }
        }

        public static string HooksDir(string dcsDir) => Path.Combine(dcsDir, "Scripts", "Hooks");
        private static string HookPath(string dcsDir) => Path.Combine(HooksDir(dcsDir), HookFile);
        private static string DialogPath(string dcsDir) => Path.Combine(dcsDir, "Scripts", "SimConnect", DialogFile);

        public static InstallState State(string dcsDir)
        {
            if (dcsDir == null) return InstallState.NoDcsFolder;
            try
            {
                if (!File.Exists(HookPath(dcsDir))) return InstallState.NotInstalled;
                bool same = File.ReadAllText(HookPath(dcsDir)) == Resource(HookFile)
                    && File.Exists(DialogPath(dcsDir)) && File.ReadAllText(DialogPath(dcsDir)) == Resource(DialogFile);
                return same ? InstallState.Current : InstallState.Outdated;
            }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
            {
                return InstallState.Outdated;
            }
        }

        /// <summary>Writes the hook script and its dialog into DCS's Saved Games folder. Throws on failure.</summary>
        public static void Install(string dcsDir)
        {
            Directory.CreateDirectory(HooksDir(dcsDir));
            Directory.CreateDirectory(Path.GetDirectoryName(DialogPath(dcsDir)));
            // Without a byte order mark: DCS's Lua reads the file as it is.
            var utf8 = new UTF8Encoding(false);
            File.WriteAllText(DialogPath(dcsDir), Resource(DialogFile), utf8);
            File.WriteAllText(HookPath(dcsDir), Resource(HookFile), utf8);
        }

        private static string Resource(string file)
        {
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("DCSBiosTRC.GameOverlay." + file))
            using (var reader = new StreamReader(stream ?? throw new InvalidOperationException(file + " is missing from the program."), Encoding.UTF8))
            {
                return reader.ReadToEnd()
                    .Replace("\r\n", "\n")
                    .Replace("{{PORT}}", Port.ToString(System.Globalization.CultureInfo.InvariantCulture))
                    .Replace("{{VERSION}}", Version);
            }
        }

        public void Dispose() => udp.Dispose();
    }
}
