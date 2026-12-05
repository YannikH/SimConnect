using System;
using System.Diagnostics;
using System.IO.Ports;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Threading;

namespace DCSBiosTRC.DcsBios
{
    public enum WriteStatus { Ok, Stalled, NoPort }

    public struct WriteResult
    {
        public WriteStatus Status;
        public double Ms;
        public WriteResult(WriteStatus status, double ms) { Status = status; Ms = ms; }
    }

    // The connection to one DCS-BIOS device: export bytes go out, the device's bytes come back.
    public interface ILink : IDisposable
    {
        event Action<byte[]> DataReceived;
        /// <summary>(message, isAlert)</summary>
        event Action<string, bool> LinkEvent;
        bool IsOpen { get; }
        /// <summary>Opens the connection. Throws if it cannot be opened.</summary>
        void Start();
        WriteResult Write(byte[] data);
    }

    // Serial port link that reports the two ways a hung or reset board shows up on the PC side:
    // writes that block (the board stopped reading) and the port going away (the board reset or
    // dropped off USB). After a loss it keeps trying to reopen the port.
    // Ported from DcsBiosDebug (Core/Links.cs).
    public sealed class SerialLink : ILink
    {
        private const int StalledWriteTimeoutMs = 100;
        // A port that reopens is not reported as back until it is seen to work: a frozen device can
        // still be opened, and fails again on first use.
        private const int ConfirmAfterQuietMs = 5000, StatusEveryMs = 30000;

        private readonly string portName;
        private readonly int baud, writeTimeoutMs;
        private readonly bool dtr, rts;
        private readonly object portLock = new object();
        private readonly object writeLock = new object();
        private readonly Stopwatch down = new Stopwatch(), sinceReopen = new Stopwatch(), sinceStatus = new Stopwatch();
        private volatile SerialPort port;
        private volatile bool stop;
        private volatile bool unconfirmed;
        private int opens;
        private bool driverTimeoutReported; // guarded by writeLock
        private Thread reader;

        public event Action<byte[]> DataReceived;
        public event Action<string, bool> LinkEvent;

        public SerialLink(string portName, int baud, bool dtr, bool rts, int writeTimeoutMs)
        {
            this.portName = portName;
            this.baud = baud;
            this.dtr = dtr;
            this.rts = rts;
            this.writeTimeoutMs = writeTimeoutMs;
        }

        public bool IsOpen => port != null && !unconfirmed;

        public void Start()
        {
            port = OpenPort();
            reader = new Thread(ReadLoop) { IsBackground = true, Name = "serial-reader " + portName };
            reader.Start();
        }

        private SerialPort OpenPort()
        {
            var p = new SerialPort(portName, baud, Parity.None, 8, StopBits.One)
            {
                Handshake = Handshake.None,
                DtrEnable = dtr,
                RtsEnable = rts,
                ReadTimeout = 200,
                WriteTimeout = writeTimeoutMs,
            };
            try
            {
                p.Open();
                return p;
            }
            catch
            {
                p.Dispose();
                throw;
            }
        }

        private void ReadLoop()
        {
            var buf = new byte[4096];
            var probe = Stopwatch.StartNew();
            while (!stop)
            {
                var p = port;
                if (p == null)
                {
                    Thread.Sleep(500);
                    if (stop) break;
                    try
                    {
                        var reopened = OpenPort();
                        if (stop)
                        {
                            reopened.Dispose();
                            break;
                        }
                        lock (portLock)
                        {
                            port = reopened;
                            unconfirmed = true;
                            opens++;
                            sinceReopen.Restart();
                        }
                    }
                    catch (Exception)
                    {
                        StillDown();
                    }
                    continue;
                }

                try
                {
                    int n = p.Read(buf, 0, buf.Length);
                    if (n > 0)
                    {
                        Confirm();
                        var data = new byte[n];
                        Array.Copy(buf, data, n);
                        DataReceived?.Invoke(data);
                    }
                }
                catch (TimeoutException)
                {
                    // Idle. A reopened port that has stayed quiet without errors counts as back.
                    if (unconfirmed && sinceReopen.ElapsedMilliseconds > ConfirmAfterQuietMs) Confirm();

                    // Once a second, check that the handle and the port still exist: a board that
                    // resets while nothing is being sent would otherwise go unnoticed.
                    if (probe.ElapsedMilliseconds < 1000) continue;
                    probe.Restart();
                    try
                    {
                        int unused = p.BytesToRead;
                        if (!PortListed()) Lost(p, "status check", null);
                    }
                    catch (Exception ex)
                    {
                        if (!stop) Lost(p, "status check", ex);
                    }
                }
                catch (Exception ex)
                {
                    if (!stop) Lost(p, "read", ex);
                }
            }
        }

        private bool PortListed() => SerialPort.GetPortNames().Contains(portName, StringComparer.OrdinalIgnoreCase);

        private static string Describe(Exception ex) => $"{ex.GetType().Name} 0x{ex.HResult:X8}: {ex.Message}";

        // Win32 ERROR_SEM_TIMEOUT (121) as an HRESULT: the driver gave up waiting for the device.
        private static bool IsDriverTimeout(Exception ex) => ex is System.IO.IOException && ex.HResult == unchecked((int)0x80070079);

        // Closes a port that failed. The start of an outage is reported as PORT LOST; a port that
        // reopened and failed again before it was seen to work is the same outage, reported only
        // as an occasional status line.
        private void Lost(SerialPort p, string operation, Exception ex)
        {
            bool first;
            lock (portLock)
            {
                if (!ReferenceEquals(port, p)) return;
                port = null;
                first = !unconfirmed;
                unconfirmed = false;
                if (first)
                {
                    opens = 0;
                    down.Restart();
                    sinceStatus.Restart();
                }
            }
            try { p.Dispose(); } catch (Exception) { /* a vanished USB port can throw on close */ }
            if (!first)
            {
                StillDown();
                return;
            }

            bool listed;
            try { listed = PortListed(); } catch (Exception) { listed = false; }
            string what = ex != null ? $"{operation} failed with {Describe(ex)}" : "the port is no longer listed";
            string meaning = listed
                ? "Windows still lists the port, so the device is still attached but has stopped answering (frozen firmware or a failing USB link), which is not a reboot"
                : "The port is gone from Windows: the device reset or dropped off USB";
            LinkEvent?.Invoke($"PORT LOST: {portName} - {what}. {meaning}. Trying to reopen.", true);
        }

        // The reopened port has been seen to work: the outage is over.
        private void Confirm()
        {
            if (!unconfirmed) return;
            double seconds;
            lock (portLock)
            {
                if (!unconfirmed || port == null) return;
                unconfirmed = false;
                seconds = down.Elapsed.TotalSeconds;
                down.Reset();
            }
            LinkEvent?.Invoke($"PORT REOPENED: {portName} works again after {seconds:F0} s", true);
        }

        private void StillDown()
        {
            string message;
            lock (portLock)
            {
                if (!down.IsRunning || sinceStatus.ElapsedMilliseconds < StatusEveryMs) return;
                sinceStatus.Restart();
                message = $"{portName} still not working after {down.Elapsed.TotalSeconds:F0} s: " + (opens > 0
                    ? $"the port could be opened {opens} times, but the device did not answer"
                    : "the port cannot be opened");
            }
            LinkEvent?.Invoke(message, false);
        }

        public WriteResult Write(byte[] data)
        {
            lock (writeLock)
            {
                var p = port;
                if (p == null) return new WriteResult(WriteStatus.NoPort, 0);
                var sw = Stopwatch.StartNew();
                try
                {
                    p.Write(data, 0, data.Length);
                    if (p.WriteTimeout != writeTimeoutMs) p.WriteTimeout = writeTimeoutMs;
                    driverTimeoutReported = false;
                    Confirm();
                    return new WriteResult(WriteStatus.Ok, sw.Elapsed.TotalMilliseconds);
                }
                catch (Exception ex) when (ex is TimeoutException || IsDriverTimeout(ex))
                {
                    // The Windows USB serial driver can report an expired write timeout as an error
                    // ("The semaphore timeout period has expired") instead of a short write. Either
                    // way the device did not take the data and the port itself is still there, so
                    // this is a stall, not a lost port.
                    if (!(ex is TimeoutException) && !driverTimeoutReported)
                    {
                        driverTimeoutReported = true;
                        LinkEvent?.Invoke($"{portName}: Windows reported the blocked write as {Describe(ex)}", false);
                    }

                    // While stalled, fail fast so the stream is not held up for seconds per packet.
                    try
                    {
                        p.DiscardOutBuffer();
                        p.WriteTimeout = StalledWriteTimeoutMs;
                    }
                    catch (Exception) { /* port is on its way out; the next write reports it */ }
                    return new WriteResult(WriteStatus.Stalled, sw.Elapsed.TotalMilliseconds);
                }
                catch (Exception ex)
                {
                    if (!stop) Lost(p, "write", ex);
                    return new WriteResult(WriteStatus.NoPort, sw.Elapsed.TotalMilliseconds);
                }
            }
        }

        public void Dispose()
        {
            stop = true;
            SerialPort p;
            lock (portLock)
            {
                p = port;
                port = null;
            }
            try { p?.Dispose(); } catch (Exception) { /* see Lost */ }
            reader?.Join(2000);
        }
    }

    // Network (Wi-Fi) instruments, reached the way DCS reaches them: export frames multicast on
    // 239.255.50.10:5010 (with loopback, so programs on this PC see them too), command lines read
    // from UDP port 7778. Only for sending test values or replays - with DCS running, network
    // instruments already get DCS's own stream.
    public sealed class NetworkLink : ILink
    {
        public const int ExportPort = 5010;
        public const int CommandPort = 7778;
        private static readonly IPEndPoint ExportEndpoint = new IPEndPoint(IPAddress.Parse("239.255.50.10"), ExportPort);

        private readonly UdpClient sender = new UdpClient();
        private readonly UdpClient receiver = new UdpClient();
        private volatile bool disposed;
        private Thread thread;

        public event Action<byte[]> DataReceived;
        public event Action<string, bool> LinkEvent;

        public bool IsOpen => !disposed;

        public void Start()
        {
            sender.MulticastLoopback = true;
            sender.Client.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.MulticastTimeToLive, 1);
            receiver.Client.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
            receiver.Client.Bind(new IPEndPoint(IPAddress.Any, CommandPort));
            thread = new Thread(ReceiveLoop) { IsBackground = true, Name = "network-instruments" };
            thread.Start();
        }

        public WriteResult Write(byte[] data)
        {
            var sw = Stopwatch.StartNew();
            try
            {
                sender.Send(data, data.Length, ExportEndpoint);
                return new WriteResult(WriteStatus.Ok, sw.Elapsed.TotalMilliseconds);
            }
            catch (Exception ex) when (ex is SocketException || ex is ObjectDisposedException)
            {
                return new WriteResult(WriteStatus.NoPort, sw.Elapsed.TotalMilliseconds);
            }
        }

        private void ReceiveLoop()
        {
            var remote = new IPEndPoint(IPAddress.Any, 0);
            while (!disposed)
            {
                byte[] packet;
                try
                {
                    packet = receiver.Receive(ref remote);
                }
                catch (Exception ex)
                {
                    if (!disposed) LinkEvent?.Invoke($"Network listener stopped: {ex.Message}", true);
                    return;
                }
                // A datagram usually holds whole lines but may lack the final newline.
                if (packet.Length > 0 && packet[packet.Length - 1] != (byte)'\n')
                {
                    Array.Resize(ref packet, packet.Length + 1);
                    packet[packet.Length - 1] = (byte)'\n';
                }
                DataReceived?.Invoke(packet);
            }
        }

        public void Dispose()
        {
            disposed = true;
            receiver.Close(); // unblocks Receive
            sender.Close();
        }
    }
}
