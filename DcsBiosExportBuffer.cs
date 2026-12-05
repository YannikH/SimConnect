using System;
using System.Collections.Generic;
using System.IO;

namespace DCSBiosTRC
{
    // A copy of the DCS-BIOS export memory that holds the values set by hand on the Instruments
    // page, and the encoder that turns it into export-stream frames the same way DCS-BIOS does:
    // sync bytes, address/count/data writes in ascending address order, update counter last.
    //
    // It knows nothing about aircraft or controls - callers pass the address, mask and shift
    // straight from the DCS-BIOS JSON. Thread-safe: values are set from the UI thread while
    // frames are built on a timer thread.
    public class DcsBiosExportBuffer
    {
        private const int UpdateCounterAddress = 0xFFFE;
        private const int SyncWord = 0x5555;
        private static readonly byte[] SyncSequence = { 0x55, 0x55, 0x55, 0x55 };

        private readonly byte[] memory = new byte[0x10000];

        // Word (even) addresses written at least once. A full frame resends all of them, so an
        // instrument that resets or is plugged in late still picks up every value.
        private readonly SortedSet<int> touchedWords = new SortedSet<int>();

        // Word addresses changed since the last frame.
        private readonly SortedSet<int> dirtyWords = new SortedSet<int>();

        private readonly object gate = new object();
        private int updateCounter;

        /// <summary>Writes an integer output: the value is shifted and masked into its 16-bit word.</summary>
        public void SetInteger(int address, int mask, int shiftBy, int value)
        {
            if (address < 0 || address > 0xFFFC || address % 2 != 0)
                throw new ArgumentOutOfRangeException(nameof(address), $"Not a DCS-BIOS integer address: {address}");

            lock (gate)
            {
                int word = memory[address] | (memory[address + 1] << 8);
                int updated = (word & ~mask) | ((value << shiftBy) & mask);
                WriteByte(address, (byte)(updated & 0xFF));
                WriteByte(address + 1, (byte)((updated >> 8) & 0xFF));
            }
        }

        /// <summary>Writes a string output, padded with spaces to its full length like DCS-BIOS does.</summary>
        public void SetString(int address, int maxLength, string text)
        {
            if (address < 0 || maxLength < 0 || address + maxLength > UpdateCounterAddress)
                throw new ArgumentOutOfRangeException(nameof(address), $"Not a DCS-BIOS string range: {address}+{maxLength}");

            text = text ?? "";
            lock (gate)
            {
                for (int i = 0; i < maxLength; i++)
                {
                    char c = i < text.Length ? text[i] : ' ';
                    // The export stream is single-byte; anything outside printable ASCII would
                    // show up as garbage on a character display anyway.
                    WriteByte(address + i, c >= 32 && c < 127 ? (byte)c : (byte)'?');
                }
            }
        }

        /// <summary>Sets every value written so far back to zero (sent with the next frame).</summary>
        public void Reset()
        {
            lock (gate)
            {
                foreach (int word in new List<int>(touchedWords))
                {
                    WriteByte(word, 0);
                    WriteByte(word + 1, 0);
                }
            }
        }

        /// <summary>True when values changed since the last frame was built.</summary>
        public bool HasChanges
        {
            get { lock (gate) { return dirtyWords.Count > 0; } }
        }

        /// <summary>
        /// Builds one export frame. With <paramref name="full"/> every value set so far is included,
        /// otherwise only the ones changed since the previous frame. Clears the change list.
        /// </summary>
        public byte[] BuildFrame(bool full)
        {
            lock (gate)
            {
                IEnumerable<int> words = full ? touchedWords : dirtyWords;
                var stream = new MemoryStream();
                stream.Write(SyncSequence, 0, SyncSequence.Length);
                WriteBlocks(stream, words);

                // DCS-BIOS ends every frame with the update counter; Arduino panels use the write
                // to 0xFFFE as "frame complete" before refreshing displays.
                updateCounter = (updateCounter + 1) % 256;
                WriteBlock(stream, UpdateCounterAddress, new List<int> { updateCounter });

                dirtyWords.Clear();
                return stream.ToArray();
            }
        }

        private void WriteByte(int address, byte value)
        {
            int word = address & ~1;
            bool firstWrite = touchedWords.Add(word);
            if (firstWrite || memory[address] != value)
            {
                memory[address] = value;
                dirtyWords.Add(word);
            }
        }

        // Groups consecutive words into one write, like DCS-BIOS's MemoryMap.flushData. A word
        // equal to 0x5555 always starts its own write: two of them back to back would read as
        // a frame sync on the instrument.
        private void WriteBlocks(Stream stream, IEnumerable<int> words)
        {
            int blockStart = -1;
            var blockValues = new List<int>();
            foreach (int word in words)
            {
                int value = memory[word] | (memory[word + 1] << 8);
                bool continues = blockStart >= 0
                    && word == blockStart + blockValues.Count * 2
                    && value != SyncWord;
                if (!continues)
                {
                    if (blockStart >= 0) WriteBlock(stream, blockStart, blockValues);
                    blockStart = word;
                    blockValues = new List<int>();
                }
                blockValues.Add(value);
            }
            if (blockStart >= 0) WriteBlock(stream, blockStart, blockValues);
        }

        private static void WriteBlock(Stream stream, int address, List<int> values)
        {
            WriteUInt16(stream, address);
            WriteUInt16(stream, values.Count * 2);
            foreach (int value in values) WriteUInt16(stream, value);
        }

        private static void WriteUInt16(Stream stream, int value)
        {
            stream.WriteByte((byte)(value & 0xFF));
            stream.WriteByte((byte)((value >> 8) & 0xFF));
        }
    }
}
