import * as zcash from './zcash';

export type ZcashSignTxData = {
    address: string;
    inputs: zcash.TxIn[];
    outputs: zcash.TxOut[];
    consensusBranchId?: string;
    version?: zcash.TxVersion;
    height?: number;
    dust?: number;
    feeRate?: number;
};
