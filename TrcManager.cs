using System;
using System.Collections.Generic;
using System.Diagnostics.SymbolStore;
using System.Linq;
using System.Management;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using TrcSdkLib;

namespace DcsBiosListener
{
    public class TrcManager
    {
        private devCore Core = new devCore(0x0000, 0xffff);
        private devGeneral gen = new devGeneral();
        private List<devGeneral> devices = new List<devGeneral>();
        private ManagementEventWatcher deviceArrivalWatcher;
        private ManagementEventWatcher deviceRemovalWatcher;

        public event EventHandler<List<devGeneral>> OnGaugesChanged;

        // Fired once per gauge write that is actually applied to hardware - i.e. after
        // SetGauge's coalescing pump (GaugeUpdateInterval) has done its rate limiting, not
        // once per incoming request. Lets the UI show a debug log of what really happened.
        public event EventHandler<GaugeUpdateAppliedEventArgs> OnGaugeUpdateApplied;

        // General-purpose debug log feed for structural gauge-list events (added/dropped) -
        // as opposed to OnGaugeUpdateApplied, which is only about writes reaching hardware.
        public event EventHandler<string> OnDebugLog;

        public TrcManager()
        {
            RebuildGaugeList();

            deviceArrivalWatcher = new ManagementEventWatcher(
                new WqlEventQuery("SELECT * FROM __InstanceCreationEvent WITHIN 2 WHERE TargetInstance ISA 'Win32_PnPEntity'"));
            deviceArrivalWatcher.EventArrived += (s, e) => RebuildGaugeList();
            deviceArrivalWatcher.Start();

            deviceRemovalWatcher = new ManagementEventWatcher(
                new WqlEventQuery("SELECT * FROM __InstanceDeletionEvent WITHIN 2 WHERE TargetInstance ISA 'Win32_PnPEntity'"));
            deviceRemovalWatcher.EventArrived += (s, e) => RebuildGaugeList();
            deviceRemovalWatcher.Start();
        }

        public async void RebuildGaugeList()
        {
            Core.FindDevices();

            var previousIds = new HashSet<ushort>(devices.Select(d => d.ProductID));

            var found = new List<devGeneral> ();
            for (int i = 0; i < 64; i++)
            {
                dev0200 gauge = Core.gauge_trc02[i];
                if (gauge != null && await SetupGaugeWithStallTimeout(gauge, () => gauge.loadCalibration()))
                {
                    found.Add(gauge);
                }
            }
            if (Core.trc0286 != null)
            {
                //Core.trc0286.initHeight();
                if (await SetupGaugeWithStallTimeout(Core.trc0286, () => Core.trc0286.loadCalibration())
                    && await SetupGaugeWithStallTimeout(Core.trc0286, () => Core.trc0286.initParameters()))
                {
                    found.Add(Core.trc0286);
                    Console.WriteLine("Altimeter Found");
                }
            }
            if (Core.trc0287 != null)
            {
                if (await SetupGaugeWithStallTimeout(Core.trc0287, () => Core.trc0287.loadCalibration()))
                {
                    found.Add(Core.trc0287);
                }
            }
            if (Core.trc0288 != null)
            {
                if (await SetupGaugeWithStallTimeout(Core.trc0288, () => Core.trc0288.loadCalibration()))
                {
                    found.Add(Core.trc0288);
                }
            }
            if (Core.trc0289 != null)
            {
                if (await SetupGaugeWithStallTimeout(Core.trc0289, () => Core.trc0289.loadCalibration()))
                {
                    found.Add(Core.trc0289);
                }
            }

            devices = found;
            Console.WriteLine($"Found TRC General guages: {devices.Count}");

            foreach (var device in found)
            {
                if (!previousIds.Contains(device.ProductID))
                {
                    OnDebugLog?.Invoke(this, $"Gauge {GetGaugeType(device)} #{device.ProductID} added");
                }
            }

            OnGaugesChanged?.Invoke(this, devices);
        }

        // RebuildGaugeList's own setup calls (loadCalibration/initParameters) are real HID
        // round-trips on the same non-cancelable SDK I/O as gauge updates, but unlike
        // PumpGaugeUpdates they previously had no timeout race around them at all - a stall
        // here (e.g. during the every-2-seconds device-arrival rescan) would hang this
        // async void method forever with no recovery. Mirrors the race in PumpGaugeUpdates,
        // and clears the SDK-level cached reference on stall so the *next* rescan actually
        // creates a fresh instance instead of finding the same wedged one still cached (see
        // DropStalledGauge).
        private async Task<bool> SetupGaugeWithStallTimeout(devGeneral device, Func<Task> setup)
        {
            Task task = setup();
            Task finished = await Task.WhenAny(task, Task.Delay(GaugeStallTimeout));
            if (finished != task)
            {
                Console.WriteLine($"Gauge {GetGaugeType(device)} #{device.ProductID} stopped responding during setup - skipped for this rescan.");
                OnDebugLog?.Invoke(this, $"Gauge {GetGaugeType(device)} #{device.ProductID} stopped responding during setup - skipped for this rescan");
                Core.CloseDevice(device.ProductID);
                return false;
            }
            await task;
            return true;
        }

        public void SetLight(int intensity)
        {
            List<devGeneral> currentDevices = devices;
            if (currentDevices.Count == 1)
            {
                if (currentDevices[0] is dev0200)
                {
                    dev0200 device = (dev0200)currentDevices[0];
                    device.setLight(intensity);
                }
            }
        }

        private static readonly TimeSpan GaugeUpdateInterval = TimeSpan.FromMilliseconds(100);

        // TrcSdkLib opens each device's FileStream with isAsync:false, so the read/write
        // timeouts it manages internally never actually abort a stuck HID transaction - they
        // just mark the Task canceled while the real blocking call keeps running on a thread
        // pool thread forever, holding the device's internal busy-lock. If a single update
        // takes anywhere near this long, the device is wedged, not just slow.
        private static readonly TimeSpan GaugeStallTimeout = TimeSpan.FromSeconds(2);

        private readonly Dictionary<int, GaugeUpdateState> pendingGaugeUpdates = new Dictionary<int, GaugeUpdateState>();

        // Last few messages actually handed to ApplyGaugeUpdate for each gauge (regardless of
        // whether they completed) - surfaced in the debug log when a gauge is dropped, so a
        // stall's cause (or just what was happening right before a manual drop) isn't lost the
        // moment the device object is thrown away.
        private const int MaxRecentGaugeMessages = 5;
        private readonly Dictionary<int, List<string>> recentGaugeMessages = new Dictionary<int, List<string>>();

        private void RecordGaugeMessage(int gaugeId, string gaugeType, JObject data)
        {
            string entry = $"{DateTime.Now:HH:mm:ss.fff} {gaugeType} {data.ToString(Formatting.None)}";
            lock (recentGaugeMessages)
            {
                if (!recentGaugeMessages.TryGetValue(gaugeId, out List<string> history))
                {
                    history = new List<string>();
                    recentGaugeMessages[gaugeId] = history;
                }
                history.Add(entry);
                if (history.Count > MaxRecentGaugeMessages)
                {
                    history.RemoveAt(0);
                }
            }
        }

        private string FormatRecentGaugeMessages(int gaugeId)
        {
            lock (recentGaugeMessages)
            {
                if (!recentGaugeMessages.TryGetValue(gaugeId, out List<string> history) || history.Count == 0)
                {
                    return "no recent messages";
                }
                return string.Join(" | ", history);
            }
        }

        private void ClearRecentGaugeMessages(int gaugeId)
        {
            lock (recentGaugeMessages)
            {
                recentGaugeMessages.Remove(gaugeId);
            }
        }

        // Data of the last update actually applied to each gauge, keyed by gauge id. Lets
        // PumpGaugeUpdates skip the HID round-trip entirely when a new request is identical to
        // what's already on the hardware - the graph runner calls SetGauge continuously even
        // when nothing changed.
        private readonly Dictionary<int, JObject> lastAppliedGaugeData = new Dictionary<int, JObject>();

        private void ClearLastAppliedGaugeData(int gaugeId)
        {
            lock (lastAppliedGaugeData)
            {
                lastAppliedGaugeData.Remove(gaugeId);
            }
        }

        private class GaugeUpdateState
        {
            public string GaugeType;
            public JObject Data;
            public bool HasPending;
            public bool IsRunning;
        }

        public Task SetGauge(string gaugeType, int gaugeId, JObject data)
        {
            GaugeUpdateState state;
            lock (pendingGaugeUpdates)
            {
                if (!pendingGaugeUpdates.TryGetValue(gaugeId, out state))
                {
                    state = new GaugeUpdateState();
                    pendingGaugeUpdates[gaugeId] = state;
                }
                state.GaugeType = gaugeType;
                state.Data = data;
                state.HasPending = true;

                if (state.IsRunning) return Task.CompletedTask;
                state.IsRunning = true;
            }

            return PumpGaugeUpdates(gaugeId, state);
        }

        private async Task PumpGaugeUpdates(int gaugeId, GaugeUpdateState state)
        {
            try
            {
                while (true)
                {
                    string gaugeType;
                    JObject data;
                    lock (pendingGaugeUpdates)
                    {
                        gaugeType = state.GaugeType;
                        data = state.Data;
                        state.HasPending = false;
                    }

                    RecordGaugeMessage(gaugeId, gaugeType, data);

                    bool unchanged;
                    lock (lastAppliedGaugeData)
                    {
                        unchanged = lastAppliedGaugeData.TryGetValue(gaugeId, out JObject lastData)
                            && JToken.DeepEquals(lastData, data);
                    }

                    if (!unchanged)
                    {
                        Task applyTask = ApplyGaugeUpdate(gaugeType, gaugeId, data);
                        Task finished = await Task.WhenAny(applyTask, Task.Delay(GaugeStallTimeout));
                        if (finished != applyTask)
                        {
                            // The underlying HID transaction never returned. Don't keep pumping
                            // into a device object that's permanently wedged (its own busy-lock
                            // will never release) - drop it and let re-enumeration pick up a
                            // fresh, unlocked instance next time this gauge is addressed, the same
                            // way a physical unplug/replug recovers it today.
                            Console.WriteLine($"Gauge {gaugeId} ({gaugeType}) stopped responding - dropping it for re-detection.");
                            OnDebugLog?.Invoke(this, $"Gauge {gaugeType} #{gaugeId} stopped responding - dropped for re-detection. Last messages: {FormatRecentGaugeMessages(gaugeId)}");
                            ClearRecentGaugeMessages(gaugeId);
                            DropStalledGauge(gaugeId);
                            return;
                        }
                        await applyTask;

                        await Task.Delay(GaugeUpdateInterval);
                    }

                    lock (pendingGaugeUpdates)
                    {
                        if (!state.HasPending) return;
                    }
                }
            }
            finally
            {
                lock (pendingGaugeUpdates)
                {
                    state.IsRunning = false;
                }
            }
        }

        // Removes the wedged device so FindGauge can no longer reach it, then re-triggers
        // discovery. The old object (and whatever thread is still stuck inside it) is simply
        // abandoned - it holds no OS resources we can safely reclaim from here.
        //
        // Core.CloseDevice is essential here, not optional cleanup: devCore.FindDevices only
        // ever creates a new device object for a slot that is currently null (see
        // RegisterNewDevices) - it never replaces one that's already populated, wedged or not.
        // Without clearing it here, the RebuildGaugeList call below would immediately re-add
        // the very same wedged object we're trying to drop.
        private void DropStalledGauge(int gaugeId)
        {
            devices = devices.Where(d => d.ProductID != gaugeId).ToList();
            Core.CloseDevice((ushort)gaugeId);
            ClearLastAppliedGaugeData(gaugeId);
            RebuildGaugeList();
        }

        private devGeneral FindGauge(int gaugeId)
        {
            return devices.FirstOrDefault(d => d.ProductID == gaugeId);
        }

        // Explicit, UI-driven removal (Gauge Debug page) for testing recovery behavior by
        // simulating a disconnect. Unlike DropStalledGauge, this does not re-trigger discovery -
        // the gauge stays gone until a rescan (RebuildGaugeList) enumerates it again. Core is
        // still cleared immediately (see DropStalledGauge) so that eventual rescan actually
        // creates a fresh instance instead of finding the old one still cached.
        public bool DropGauge(int gaugeId)
        {
            devGeneral device = FindGauge(gaugeId);
            if (device == null) return false;

            devices = devices.Where(d => d.ProductID != gaugeId).ToList();
            Core.CloseDevice((ushort)gaugeId);
            OnDebugLog?.Invoke(this, $"Gauge {GetGaugeType(device)} #{gaugeId} manually dropped. Last messages: {FormatRecentGaugeMessages(gaugeId)}");
            ClearRecentGaugeMessages(gaugeId);
            ClearLastAppliedGaugeData(gaugeId);
            OnGaugesChanged?.Invoke(this, devices);
            return true;
        }

        public async Task ApplyGaugeUpdate(string gaugeType, int gaugeId, JObject data)
        {
            //Console.WriteLine($"Updating gauge {gaugeType}");
            devGeneral device = FindGauge(gaugeId);
            if (device == null) return;
            bool applied = false;
            switch (gaugeType)
            {
                case "General":
                    if (device is dev0200 gauge)
                    {
                        int light = data["light"].Value<int>();
                        int s1 = data["Servo1"].Value<int>();
                        int s2 = data["Servo2"].Value<int>();
                        Console.WriteLine($"Setting gauge {gaugeId} light to {light}");
                        // Awaited (and sequenced) deliberately: these used to be fired without
                        // awaiting, which meant a stuck HID write here was invisible to
                        // PumpGaugeUpdates' stall-timeout race (it only ever awaited this
                        // method's own Task, which used to complete immediately regardless).
                        int lightResult = await gauge.setLight(light);
                        int servo1Result = await gauge.setServo(1, Math.Min(Math.Max(500, s1), 2500));
                        int servo2Result = await gauge.setServo(2, Math.Min(Math.Max(500, s2), 2500));
                        applied = lightResult >= 0 && servo1Result >= 0 && servo2Result >= 0;
                    }
                    break;
                case "Altimeter":
                    if (device is dev0286 altimeter)
                    {
                        int light = data["light"].Value<int>();
                        int lightResult = await altimeter.setLight(light);
                        int alt = data["AltFt"].Value<int>();
                        int heightResult = await altimeter.setHeight(alt);
                        applied = lightResult >= 0 && heightResult >= 0;
                    }
                    break;
                case "AltimeterAdjust":
                    if (device is dev0286 altimeterAdjust)
                    {
                        int adjustment = data["adjust"].Value<int>();
                        Console.WriteLine($"Adjust {adjustment}");
                        int adjustResult = 0;
                        if (adjustment == -1)
                        {
                            Console.WriteLine("ADJ Down");
                            adjustResult = await altimeterAdjust.AdjustInternalHeightDown();
                        }
                        else if (adjustment == 1)
                        {
                            Console.WriteLine("ADJ Up");
                            adjustResult = await altimeterAdjust.AdjustInternalHeightUp();
                        }
                        applied = adjustResult >= 0;
                    }
                    break;
                case "HeadingIndicator":
                    if (device is dev0288 headingIndicator)
                    {
                        float direction = data["direction"].Value<float>();
                        int compassResult = await headingIndicator.setCompass(direction);
                        int light = data["light"].Value<int>();
                        int lightResult = await headingIndicator.setLight(light);
                        applied = compassResult >= 0 && lightResult >= 0;
                    }
                    break;
            }

            if (applied)
            {
                lock (lastAppliedGaugeData)
                {
                    lastAppliedGaugeData[gaugeId] = data;
                }

                OnGaugeUpdateApplied?.Invoke(this, new GaugeUpdateAppliedEventArgs
                {
                    GaugeType = gaugeType,
                    GaugeId = gaugeId,
                    Data = data,
                    Timestamp = DateTime.Now,
                });
            }
        }

        public List<devGeneral> GetGauges()
        {
            return this.devices;
        }

        public class GaugeUpdateAppliedEventArgs : EventArgs
        {
            public string GaugeType;
            public int GaugeId;
            public JObject Data;
            public DateTime Timestamp;
        }

        public static string GetGaugeType(devGeneral device)
        {
            switch (device)
            {
                case dev0200 _:
                    return "General";
                case dev0286 _:
                    return "Altimeter";
                case dev0288 _:
                    return "HeadingIndicator";
                default:
                    return "Unknown";
            }
        }
    }
}
