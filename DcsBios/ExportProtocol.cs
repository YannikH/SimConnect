using System;
using System.Collections.Generic;
using System.Linq;

namespace DCSBiosTRC.DcsBios
{
    // Parser for the DCS-BIOS export stream. Mirrors the state machine in the DCS-BIOS Arduino
    // library, so it interprets the bytes the same way firmware built on that library would.
    // Stream layout: 0x55 0x55 0x55 0x55, then repeated [address u16][count u16][count data bytes]
    // (little endian). A write to 0xFFFE marks the end of a frame.
    // Ported from DcsBiosDebug (Core/Protocol.cs).
    public sealed class ExportParser
    {
        private enum State { WaitForSync, AddressLow, AddressHigh, CountLow, CountHigh, DataLow, DataHigh }

        public const int FrameEndAddress = 0xFFFE;

        private State state = State.WaitForSync;
        private int syncRun, address, count, data;

        /// <summary>Called for every 16-bit word written: (address, value).</summary>
        public Action<int, int> OnWrite { get; set; }
        public Action OnFrameEnd { get; set; }

        /// <summary>True right after a complete frame, before any byte of the next one.</summary>
        public bool AtFrameBoundary { get; private set; } = true;
        public long FramesSeen { get; private set; }

        public void Feed(byte[] bytes)
        {
            foreach (byte c in bytes)
            {
                switch (state)
                {
                    case State.AddressLow:
                        address = c;
                        state = State.AddressHigh;
                        AtFrameBoundary = false;
                        break;
                    case State.AddressHigh:
                        address |= c << 8;
                        state = address != 0x5555 ? State.CountLow : State.WaitForSync;
                        break;
                    case State.CountLow:
                        count = c;
                        state = State.CountHigh;
                        break;
                    case State.CountHigh:
                        count |= c << 8;
                        state = count > 0 ? State.DataLow : State.AddressLow;
                        break;
                    case State.DataLow:
                        data = c;
                        count--;
                        state = State.DataHigh;
                        break;
                    case State.DataHigh:
                        data |= c << 8;
                        if (count > 0) count--;
                        OnWrite?.Invoke(address, data);
                        if (address == FrameEndAddress)
                        {
                            FramesSeen++;
                            AtFrameBoundary = true;
                            OnFrameEnd?.Invoke();
                        }
                        address = (address + 2) & 0xFFFF;
                        state = count == 0 ? State.AddressLow : State.DataLow;
                        break;
                }

                syncRun = c == 0x55 ? syncRun + 1 : 0;
                if (syncRun == 4)
                {
                    state = State.AddressLow;
                    syncRun = 0;
                }
            }
        }
    }

    // Builds export-stream frames (for state snapshots during replays and for test outputs).
    public static class FrameBuilder
    {
        private const int MaxWriteBytes = 1024;
        public static readonly byte[] Sync = { 0x55, 0x55, 0x55, 0x55 };

        /// <summary>
        /// Appends write accesses for data[offset..offset+length) at address, split so the payload
        /// never contains the four-byte sync sequence.
        /// </summary>
        public static void AppendWrite(List<byte> dst, int address, byte[] data, int offset, int length)
        {
            if ((address & 1) != 0 || (length & 1) != 0)
                throw new ArgumentException("Address and length must be even.");

            while (length > 0)
            {
                int len = Math.Min(length, MaxWriteBytes);
                int run = IndexOfSync(data, offset, len);
                if (run >= 0) len = (run + 2) & ~1; // cut inside the run; the next header breaks it up

                dst.Add((byte)address);
                dst.Add((byte)(address >> 8));
                dst.Add((byte)len);
                dst.Add((byte)(len >> 8));
                for (int i = 0; i < len; i++) dst.Add(data[offset + i]);

                address += len;
                offset += len;
                length -= len;
            }
        }

        private static int IndexOfSync(byte[] data, int offset, int length)
        {
            for (int i = 0; i + 4 <= length; i++)
            {
                if (data[offset + i] == 0x55 && data[offset + i + 1] == 0x55 && data[offset + i + 2] == 0x55 && data[offset + i + 3] == 0x55)
                    return i;
            }
            return -1;
        }

        private static void AppendFrameEnd(List<byte> dst, int endWord)
        {
            if (endWord == 0x5555) endWord = 0x5554; // would merge with the next sync sequence
            dst.Add(0xFE);
            dst.Add(0xFF);
            dst.Add(2);
            dst.Add(0);
            dst.Add((byte)endWord);
            dst.Add((byte)(endWord >> 8));
        }

        /// <summary>One complete frame: sync, a single write, end-of-frame marker.</summary>
        public static byte[] BuildFrame(int address, byte[] data, int endWord)
        {
            var f = new List<byte>(Sync);
            AppendWrite(f, address, data, 0, data.Length);
            AppendFrameEnd(f, endWord);
            return f.ToArray();
        }

        /// <summary>A frame that changes nothing: sync and the end-of-frame marker, as DCS sends when no control changed.</summary>
        public static byte[] BuildIdleFrame(int endWord)
        {
            var f = new List<byte>(Sync);
            AppendFrameEnd(f, endWord);
            return f.ToArray();
        }

        /// <summary>
        /// Encodes the given memory words as a series of complete frames (ascending addresses, each
        /// frame at most roughly maxFrameBytes), like DCS-BIOS does when it syncs.
        /// </summary>
        public static List<byte[]> BuildSnapshotFrames(byte[] memory, IEnumerable<int> writtenWords, int maxFrameBytes = 512)
        {
            const int maxRun = 128;
            int endWord = memory[ExportParser.FrameEndAddress] | (memory[ExportParser.FrameEndAddress + 1] << 8);
            var frames = new List<byte[]>();
            var cur = new List<byte>(Sync);

            void Flush(int start, int len)
            {
                if (len == 0) return;
                var encoded = new List<byte>(len + 4);
                AppendWrite(encoded, start, memory, start, len);
                if (cur.Count > Sync.Length && cur.Count + encoded.Count > maxFrameBytes)
                {
                    AppendFrameEnd(cur, endWord);
                    frames.Add(cur.ToArray());
                    cur = new List<byte>(Sync);
                }
                cur.AddRange(encoded);
            }

            int runStart = -1, runLen = 0;
            foreach (int addr in writtenWords.Where(a => a != ExportParser.FrameEndAddress).OrderBy(a => a))
            {
                if (runLen > 0 && addr == runStart + runLen && runLen < maxRun)
                {
                    runLen += 2;
                    continue;
                }
                Flush(runStart, runLen);
                runStart = addr;
                runLen = 2;
            }
            Flush(runStart, runLen);

            if (cur.Count > Sync.Length)
            {
                AppendFrameEnd(cur, endWord);
                frames.Add(cur.ToArray());
            }
            return frames;
        }
    }
}
