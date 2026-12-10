import type { StereoBuffer } from "./dsp";

/** Encodes a stereo float buffer as a 16-bit PCM WAV file. */
export function encodeWav16(buf: StereoBuffer, sampleRate: number): Buffer {
  const channels = 2;
  const bytesPerSample = 2;
  const dataSize = buf.length * channels * bytesPerSample;
  const out = Buffer.alloc(44 + dataSize);
  out.write("RIFF", 0, "ascii");
  out.writeUInt32LE(36 + dataSize, 4);
  out.write("WAVE", 8, "ascii");
  out.write("fmt ", 12, "ascii");
  out.writeUInt32LE(16, 16); // PCM chunk size
  out.writeUInt16LE(1, 20); // PCM format
  out.writeUInt16LE(channels, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
  out.writeUInt16LE(channels * bytesPerSample, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "ascii");
  out.writeUInt32LE(dataSize, 40);
  let o = 44;
  for (let i = 0; i < buf.length; i++) {
    for (const ch of [buf.left, buf.right]) {
      const s = Math.max(-1, Math.min(1, ch[i]!));
      out.writeInt16LE(Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), o);
      o += 2;
    }
  }
  return out;
}
