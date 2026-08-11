/**
 * Minimal client-side ZIP writer, "store" method only (no deflate) — the batch
 * pipeline's entries are already-compressed mp4/webm clips, so there's nothing
 * to gain from re-compressing them, and skipping deflate keeps this a small,
 * dependency-free file rather than pulling in a zip library. Not zip64-aware;
 * fine for the handful of short clips a batch run produces.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { time: number; date: number } {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const dosDate = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0xf) << 5) | (date.getDate() & 0x1f);
  return { time, date: dosDate };
}

class ByteWriter {
  // `Uint8Array`'s buffer generic (`ArrayBuffer | SharedArrayBuffer`) is wider than what
  // `BlobPart` accepts — every chunk here is always backed by a fresh, non-shared buffer,
  // so the mismatch is cast away once here rather than threaded through every call site.
  private chunks: BlobPart[] = [];
  private length = 0;

  get offset(): number {
    return this.length;
  }

  writeBytes(bytes: Uint8Array): void {
    this.chunks.push(bytes as BlobPart);
    this.length += bytes.length;
  }

  writeUint16(value: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, value, true);
    this.writeBytes(b);
  }

  writeUint32(value: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, value, true);
    this.writeBytes(b);
  }

  toBlob(type: string): Blob {
    return new Blob(this.chunks, { type });
  }
}

export interface ZipEntryInput {
  name: string;
  data: Blob;
}

export async function createZipBlob(entries: ZipEntryInput[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const writer = new ByteWriter();
  const { time: dosTime, date: dosDate } = toDosDateTime(new Date());

  const central: Array<{ nameBytes: Uint8Array; crc: number; size: number; offset: number }> = [];

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = new Uint8Array(await entry.data.arrayBuffer());
    const crc = crc32(data);
    const offset = writer.offset;

    writer.writeUint32(0x04034b50); // local file header signature
    writer.writeUint16(20); // version needed to extract
    writer.writeUint16(0x0800); // general purpose flag: UTF-8 name
    writer.writeUint16(0); // compression method: store
    writer.writeUint16(dosTime);
    writer.writeUint16(dosDate);
    writer.writeUint32(crc);
    writer.writeUint32(data.length); // compressed size
    writer.writeUint32(data.length); // uncompressed size
    writer.writeUint16(nameBytes.length);
    writer.writeUint16(0); // extra field length
    writer.writeBytes(nameBytes);
    writer.writeBytes(data);

    central.push({ nameBytes, crc, size: data.length, offset });
  }

  const centralDirOffset = writer.offset;
  for (const rec of central) {
    writer.writeUint32(0x02014b50); // central file header signature
    writer.writeUint16(20); // version made by
    writer.writeUint16(20); // version needed to extract
    writer.writeUint16(0x0800);
    writer.writeUint16(0); // store
    writer.writeUint16(dosTime);
    writer.writeUint16(dosDate);
    writer.writeUint32(rec.crc);
    writer.writeUint32(rec.size);
    writer.writeUint32(rec.size);
    writer.writeUint16(rec.nameBytes.length);
    writer.writeUint16(0); // extra field length
    writer.writeUint16(0); // file comment length
    writer.writeUint16(0); // disk number start
    writer.writeUint16(0); // internal file attributes
    writer.writeUint32(0); // external file attributes
    writer.writeUint32(rec.offset);
    writer.writeBytes(rec.nameBytes);
  }
  const centralDirSize = writer.offset - centralDirOffset;

  writer.writeUint32(0x06054b50); // end of central directory signature
  writer.writeUint16(0); // disk number
  writer.writeUint16(0); // disk with central directory start
  writer.writeUint16(central.length);
  writer.writeUint16(central.length);
  writer.writeUint32(centralDirSize);
  writer.writeUint32(centralDirOffset);
  writer.writeUint16(0); // comment length

  return writer.toBlob('application/zip');
}
