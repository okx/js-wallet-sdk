import { pushData } from './writer';

export const SCRIPT_SIZE = {
    p2pkh: 26,
    p2sh: 24,
};

export function writeSigScript(signature: Uint8Array, pk: Uint8Array) {
    const buf = Buffer.alloc(5 + signature.length + pk.length);
    let offset = 0;

    const psl = pushData(signature.length + 1);
    psl.copy(buf, offset);
    offset += psl.length;
    Buffer.from(signature).copy(buf, offset);
    offset += signature.length;
    buf[offset] = 1;
    offset += 1;

    const pkl = pushData(pk.length);
    pkl.copy(buf, offset);
    offset += pkl.length;
    Buffer.from(pk).copy(buf, offset);
    offset += pk.length;

    return buf.subarray(0, offset);
}
