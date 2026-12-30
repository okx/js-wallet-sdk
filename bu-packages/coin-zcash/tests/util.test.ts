import {
    BufferWriter,
    BufferReader,
    writeCompactInt,
    readCompactInt,
    pushData,
} from '../src/zcash/writer';

describe('Writer Utilities', () => {
    describe('BufferWriter', () => {
        it('should write UInt32LE', () => {
            const writer = new BufferWriter();
            writer.writeUInt32LE(0x12345678);
            expect(writer.toHex()).toBe('78563412');
        });

        it('should write multiple UInt32LE values', () => {
            const writer = new BufferWriter();
            writer.writeUInt32LE(0x12345678).writeUInt32LE(0xabcdef00);
            expect(writer.toHex()).toBe('7856341200efcdab');
        });

        it('should write BigInt64LE', () => {
            const writer = new BufferWriter();
            writer.writeBigInt64LE(0x1234567890abcdefn);
            expect(writer.toHex()).toBe('efcdab9078563412');
        });

        it('should write BigInt64LE with number', () => {
            const writer = new BufferWriter();
            writer.writeBigInt64LE(0x12345678);
            expect(writer.toHex()).toBe('7856341200000000');
        });

        it('should write bytes', () => {
            const writer = new BufferWriter();
            writer.writeBytes(Buffer.from([0x01, 0x02, 0x03]));
            expect(writer.toHex()).toBe('010203');
        });

        it('should write Uint8Array', () => {
            const writer = new BufferWriter();
            writer.writeBytes(new Uint8Array([0x01, 0x02, 0x03]));
            expect(writer.toHex()).toBe('010203');
        });

        it('should write hex string', () => {
            const writer = new BufferWriter();
            writer.writeHex('deadbeef');
            expect(writer.toHex()).toBe('deadbeef');
        });

        it('should write hex string reversed', () => {
            const writer = new BufferWriter();
            writer.writeHexReversed('deadbeef');
            expect(writer.toHex()).toBe('efbeadde');
        });

        it('should write byte', () => {
            const writer = new BufferWriter();
            writer.writeByte(0x42);
            expect(writer.toHex()).toBe('42');
        });

        it('should write compact int', () => {
            const writer = new BufferWriter();
            writer.writeCompactInt(5);
            expect(writer.toHex()).toBe('05');
        });

        it('should chain multiple write operations', () => {
            const writer = new BufferWriter();
            writer
                .writeByte(0x01)
                .writeUInt32LE(0x12345678)
                .writeHex('deadbeef');
            expect(writer.toHex()).toBe('0178563412deadbeef');
        });

        it('should convert to buffer', () => {
            const writer = new BufferWriter();
            writer.writeByte(0x42);
            const buffer = writer.toBuffer();
            expect(buffer).toBeInstanceOf(Buffer);
            expect(buffer.length).toBe(1);
            expect(buffer[0]).toBe(0x42);
        });
    });

    describe('BufferReader', () => {
        it('should read UInt32LE', () => {
            const reader = new BufferReader('78563412');
            expect(reader.readUInt32LE()).toBe(0x12345678);
        });

        it('should read multiple UInt32LE values', () => {
            const reader = new BufferReader('7856341200efcdab');
            expect(reader.readUInt32LE()).toBe(0x12345678);
            expect(reader.readUInt32LE()).toBe(0xabcdef00);
        });

        it('should read BigInt64LE', () => {
            const reader = new BufferReader('efcdab9078563412');
            expect(reader.readBigInt64LE()).toBe(0x1234567890abcdefn);
        });

        it('should read bytes', () => {
            const reader = new BufferReader('010203');
            const bytes = reader.readBytes(3);
            expect(bytes.toString('hex')).toBe('010203');
        });

        it('should read bytes reversed', () => {
            const reader = new BufferReader('010203');
            const bytes = reader.readBytesReversed(3);
            expect(bytes.toString('hex')).toBe('030201');
        });

        it('should read byte', () => {
            const reader = new BufferReader('42');
            expect(reader.readByte()).toBe(0x42);
        });

        it('should peek byte without advancing offset', () => {
            const reader = new BufferReader('4243');
            expect(reader.peekByte()).toBe(0x42);
            expect(reader.peekByte()).toBe(0x42);
            expect(reader.readByte()).toBe(0x42);
        });

        it('should read hex', () => {
            const reader = new BufferReader('deadbeef');
            expect(reader.readHex(4)).toBe('deadbeef');
        });

        it('should read hex reversed', () => {
            const reader = new BufferReader('deadbeef');
            expect(reader.readHexReversed(4)).toBe('efbeadde');
        });

        it('should skip bytes', () => {
            const reader = new BufferReader('0102030405');
            reader.skip(2);
            expect(reader.readByte()).toBe(0x03);
        });

        it('should get offset', () => {
            const reader = new BufferReader('010203');
            expect(reader.getOffset()).toBe(0);
            reader.readByte();
            expect(reader.getOffset()).toBe(1);
        });

        it('should get remaining bytes', () => {
            const reader = new BufferReader('0102030405');
            expect(reader.remaining()).toBe(5);
            reader.readByte();
            expect(reader.remaining()).toBe(4);
        });

        it('should read compact int', () => {
            const reader = new BufferReader('05');
            expect(reader.readCompactInt()).toBe(5);
        });

        it('should read from hex string', () => {
            const reader = new BufferReader('deadbeef');
            expect(reader.readHex(4)).toBe('deadbeef');
        });

        it('should read from Buffer', () => {
            const buffer = Buffer.from([0x01, 0x02, 0x03]);
            const reader = new BufferReader(buffer);
            expect(reader.readByte()).toBe(0x01);
            expect(reader.readByte()).toBe(0x02);
            expect(reader.readByte()).toBe(0x03);
        });
    });

    describe('writeCompactInt', () => {
        it('should write compact int for value < 0xfd', () => {
            const result = writeCompactInt(0x42);
            expect(result.toString('hex')).toBe('42');
            expect(result.length).toBe(1);
        });

        it('should write compact int for value <= 0xffff', () => {
            const result = writeCompactInt(0x1234);
            expect(result.toString('hex')).toBe('fd3412');
            expect(result.length).toBe(3);
        });

        it('should write compact int for value <= 0xffffffff', () => {
            const result = writeCompactInt(0x12345678);
            expect(result.toString('hex')).toBe('fe78563412');
            expect(result.length).toBe(5);
        });

        it('should write compact int for value > 0xffffffff', () => {
            // 0x1fffffffffffff = 2^53 - 1
            const result = writeCompactInt(Number.MAX_SAFE_INTEGER);
            expect(result.toString('hex')).toBe('ffffffffffffff1f00');
            expect(result.length).toBe(9);
        });

        it('should write compact int for 0xfd', () => {
            const result = writeCompactInt(0xfd);
            expect(result.toString('hex')).toBe('fdfd00');
            expect(result.length).toBe(3);
        });

        it('should write compact int for 0xfe', () => {
            const result = writeCompactInt(0xfe);
            expect(result.toString('hex')).toBe('fdfe00');
            expect(result.length).toBe(3);
        });

        it('should write compact int for 0xffff', () => {
            const result = writeCompactInt(0xffff);
            expect(result.toString('hex')).toBe('fdffff');
            expect(result.length).toBe(3);
        });

        it('should write compact int for 0x10000', () => {
            const result = writeCompactInt(0x10000);
            expect(result.toString('hex')).toBe('fe00000100');
            expect(result.length).toBe(5);
        });

        it('should write compact int for 0xffffffff', () => {
            const result = writeCompactInt(0xffffffff);
            expect(result.toString('hex')).toBe('feffffffff');
            expect(result.length).toBe(5);
        });
    });

    describe('readCompactInt', () => {
        it('should read compact int for value < 0xfd', () => {
            const buf = Buffer.from([0x42]);
            const result = readCompactInt(buf, 0);
            expect(result.value).toBe(0x42);
            expect(result.bytesRead).toBe(1);
        });

        it('should read compact int for value <= 0xffff', () => {
            const buf = Buffer.from('fd3412', 'hex');
            const result = readCompactInt(buf, 0);
            expect(result.value).toBe(0x1234);
            expect(result.bytesRead).toBe(3);
        });

        it('should read compact int for value <= 0xffffffff', () => {
            const buf = Buffer.from('fe78563412', 'hex');
            const result = readCompactInt(buf, 0);
            expect(result.value).toBe(0x12345678);
            expect(result.bytesRead).toBe(5);
        });

        it('should read compact int for value > 0xffffffff', () => {
            const buf = Buffer.from('ffefcdab9078563412', 'hex');
            const result = readCompactInt(buf, 0);
            expect(result.value).toBe(0x1234567890abcdef);
            expect(result.bytesRead).toBe(9);
        });

        it('should read compact int at offset', () => {
            const buf = Buffer.from('0102fd3412', 'hex');
            const result = readCompactInt(buf, 2);
            expect(result.value).toBe(0x1234);
            expect(result.bytesRead).toBe(3);
        });
    });

    describe('pushData', () => {
        it('should push data for length < 0x4c', () => {
            const result = pushData(0x20);
            expect(result.toString('hex')).toBe('20');
            expect(result.length).toBe(1);
        });

        it('should push data for length >= 0x4c', () => {
            const result = pushData(0x4c);
            expect(result.toString('hex')).toBe('4c4c');
            expect(result.length).toBe(2);
        });

        it('should push data for length > 0x4c', () => {
            const result = pushData(0x80);
            expect(result.toString('hex')).toBe('4c80');
            expect(result.length).toBe(2);
        });

        it('should push data for length 0', () => {
            const result = pushData(0);
            expect(result.toString('hex')).toBe('00');
            expect(result.length).toBe(1);
        });

        it('should push data for length 0x4b (max single byte)', () => {
            const result = pushData(0x4b);
            expect(result.toString('hex')).toBe('4b');
            expect(result.length).toBe(1);
        });
    });

    describe('Writer-Reader Roundtrip', () => {
        it('should write and read UInt32LE', () => {
            const writer = new BufferWriter();
            writer.writeUInt32LE(0x12345678);
            const reader = new BufferReader(writer.toHex());
            expect(reader.readUInt32LE()).toBe(0x12345678);
        });

        it('should write and read BigInt64LE', () => {
            const writer = new BufferWriter();
            writer.writeBigInt64LE(0x1234567890abcdefn);
            const reader = new BufferReader(writer.toHex());
            expect(reader.readBigInt64LE()).toBe(0x1234567890abcdefn);
        });

        it('should write and read compact int', () => {
            const writer = new BufferWriter();
            writer.writeCompactInt(0x1234);
            const reader = new BufferReader(writer.toHex());
            expect(reader.readCompactInt()).toBe(0x1234);
        });

        it('should write and read multiple values', () => {
            const writer = new BufferWriter();
            writer
                .writeByte(0x01)
                .writeUInt32LE(0x12345678)
                .writeCompactInt(0x42)
                .writeHex('deadbeef');

            const reader = new BufferReader(writer.toHex());
            expect(reader.readByte()).toBe(0x01);
            expect(reader.readUInt32LE()).toBe(0x12345678);
            expect(reader.readCompactInt()).toBe(0x42);
            expect(reader.readHex(4)).toBe('deadbeef');
        });
    });
});
