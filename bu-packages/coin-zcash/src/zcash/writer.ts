export class BufferWriter {
    private chunks: Buffer[] = [];

    writeUInt32LE(value: number): this {
        const buf = Buffer.alloc(4);
        buf.writeUInt32LE(value >>> 0);
        this.chunks.push(buf);
        return this;
    }

    writeBigInt64LE(value: bigint | number): this {
        const buf = Buffer.alloc(8);
        buf.writeBigInt64LE(BigInt(value));
        this.chunks.push(buf);
        return this;
    }

    writeBytes(data: Buffer | Uint8Array): this {
        this.chunks.push(Buffer.from(data));
        return this;
    }

    writeHex(hex: string): this {
        this.chunks.push(Buffer.from(hex, 'hex'));
        return this;
    }

    writeHexReversed(hex: string): this {
        const buf = Buffer.from(hex, 'hex');
        buf.reverse();
        this.chunks.push(buf);
        return this;
    }

    writeByte(value: number): this {
        this.chunks.push(Buffer.from([value]));
        return this;
    }

    writeCompactInt(value: number): this {
        this.chunks.push(writeCompactInt(value));
        return this;
    }

    toBuffer(): Buffer {
        return Buffer.concat(this.chunks);
    }

    toHex(): string {
        return this.toBuffer().toString('hex');
    }
}

export class BufferReader {
    private buf: Buffer;
    private offset: number = 0;

    constructor(data: Buffer | string) {
        this.buf = typeof data === 'string' ? Buffer.from(data, 'hex') : data;
    }

    readUInt32LE(): number {
        const value = this.buf.readUInt32LE(this.offset);
        this.offset += 4;
        return value;
    }

    readBigInt64LE(): bigint {
        const value = this.buf.readBigInt64LE(this.offset);
        this.offset += 8;
        return value;
    }

    readBytes(length: number): Buffer {
        const value = this.buf.subarray(this.offset, this.offset + length);
        this.offset += length;
        return Buffer.from(value);
    }

    readBytesReversed(length: number): Buffer {
        const value = Buffer.from(
            this.buf.subarray(this.offset, this.offset + length)
        );
        value.reverse();
        this.offset += length;
        return value;
    }

    readByte(): number {
        return this.buf[this.offset++];
    }

    peekByte(): number {
        return this.buf[this.offset];
    }

    readCompactInt(): number {
        const { value, bytesRead } = readCompactInt(this.buf, this.offset);
        this.offset += bytesRead;
        return value;
    }

    readHex(length: number): string {
        return this.readBytes(length).toString('hex');
    }

    readHexReversed(length: number): string {
        return this.readBytesReversed(length).toString('hex');
    }

    skip(length: number): this {
        this.offset += length;
        return this;
    }

    getOffset(): number {
        return this.offset;
    }

    remaining(): number {
        return this.buf.length - this.offset;
    }
}

// Only supports value up to Number.MAX_SAFE_INTEGER
// This is enough for our use case for inputs/output lengths
export function writeCompactInt(value: number): Buffer {
    if (value < 0xfd) {
        return Buffer.from([value]);
    } else if (value <= 0xffff) {
        const buffer = Buffer.alloc(3);
        buffer[0] = 0xfd;
        buffer.writeUInt16LE(value, 1);
        return buffer;
    } else if (value <= 0xffffffff) {
        const buffer = Buffer.alloc(5);
        buffer[0] = 0xfe;
        buffer.writeUInt32LE(value, 1);
        return buffer;
    } else {
        const buffer = Buffer.alloc(9);
        buffer[0] = 0xff;
        buffer.writeBigUInt64LE(BigInt(value), 1);
        return buffer;
    }
}

export function readCompactInt(
    buf: Buffer,
    offset: number
): { value: number; bytesRead: number } {
    const firstByte = buf[offset];

    if (firstByte < 0xfd) {
        return { value: firstByte, bytesRead: 1 };
    } else if (firstByte === 0xfd) {
        return { value: buf.readUInt16LE(offset + 1), bytesRead: 3 };
    } else if (firstByte === 0xfe) {
        return { value: buf.readUInt32LE(offset + 1), bytesRead: 5 };
    } else {
        return { value: Number(buf.readBigUInt64LE(offset + 1)), bytesRead: 9 };
    }
}

export function pushData(length: number): Buffer {
    const buf = Buffer.alloc(2);
    let offset = 0;
    if (length < 0x4c) {
        buf[0] = length;
        offset += 1;
    } else {
        buf[0] = 0x4c;
        buf[1] = length;
        offset += 2;
    }
    return buf.subarray(0, offset);
}
