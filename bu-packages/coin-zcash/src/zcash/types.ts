export type AddressType = 'p2pkh' | 'p2sh';
export type TxVersion = 4 | 5;

export type TxIn = {
    address: string;
    txId: string;
    vOut: number;
    amount: number;
    script?: Uint8Array;
    sequence?: number;
    scriptSig?: Uint8Array;
};

export type TxOut = {
    address: string;
    amount: number;
    script?: Uint8Array;
};

export type Tx = {
    version: TxVersion;
    consensusBranchId: number;
    locktime: number;
    height: number;
    inputs: TxIn[];
    outputs: TxOut[];
    fee: number;
};

export type SignedTx = Tx & {
    pk: Uint8Array;
    signatures: Uint8Array[];
};

export type Network = {
    p2pkhPrefix: Uint8Array;
    p2shPrefix: Uint8Array;
    wif: number;
};
