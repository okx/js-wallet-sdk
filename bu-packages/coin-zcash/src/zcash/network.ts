import { Network } from './types';

export const MAINNET: Network = {
    p2pkhPrefix: new Uint8Array([0x1c, 0xb8]),
    p2shPrefix: new Uint8Array([0x1c, 0xbd]),
    wif: 0x80,
};

export const TESTNET: Network = {
    p2pkhPrefix: new Uint8Array([0x1d, 0x25]),
    p2shPrefix: new Uint8Array([0x1c, 0xba]),
    wif: 0xef,
};
