// Public types for the Solana Gas Station feature (build-transfer / build-gasless / multi-signer sign).
// Naming follows the coin-base *Params / *Result convention. `encoding` governs both how an input tx
// blob is decoded and how the returned tx blob is encoded (output encoding == input encoding).

export type SolEncoding = 'base58' | 'base64'; // default 'base58'

// Resolved contents of one Address Lookup Table — required (offline) to build/sign v0 txs that
// reference lookup tables. `key` matches Solana's AddressLookupTableAccount.key.
export type LookupTableAccount = {
    key: string; // base58 LUT account pubkey
    addresses: string[]; // full address list (base58), covering every referenced index
};

// Build-only transfer (native SOL when `mint` omitted; SPL/Token-2022 token transfer when set).
export type TransferBuildParams = {
    from: string; // sender AND fee-payer/signer (accounts[0])
    to: string; // recipient
    amount: string; // smallest unit (decimal string; u64-safe via BigInt)
    recentBlockHash: string;
    mint?: string; // omit = native SOL; set = SPL/Token-2022 token transfer
    decimals?: number; // required for Token-2022 (TransferChecked); ignored for SPL v1
    token2022?: boolean; // default false
    createAssociatedAddress?: boolean; // default false; prepend a create-ATA for the recipient
    computeUnitLimit?: number; // optional ComputeBudget
    computeUnitPrice?: number; // optional ComputeBudget (microLamports)
    version?: 'legacy' | 'v0'; // default 'legacy'; 'v0' = build a versioned (v0) tx
    encoding?: SolEncoding; // default base58; output == input
    label?: string; // optional caller id; echoed in the matching batch result
};

// Build-only gasless wrap: prepends the relayer as fee-payer slot 0, appends the gas-payment transfer.
export type GaslessBuildParams = {
    serializedTx: string; // business tx to wrap (base58/base64)
    encoding?: SolEncoding;
    fromAddress: string; // the user (becomes signer accounts[1])
    relayerPubKey: string; // fee-payer accounts[0]
    gasPaymentMint: string; // REQUIRED — SPL/Token-2022 mint; no native-SOL fallback
    gasPaymentValue: string; // smallest unit (decimal string; u64-safe)
    gasPaymentDecimal?: number; // required for Token-2022 (TransferChecked)
    gasPaymentToken2022?: boolean; // default false
    createRelayerAta?: boolean; // default true; prepend an idempotent create of the relayer's gas-payment
    // ATA (no-op if it exists). Set false to omit it and save tx size (~Solana's 1232-byte limit) when the
    // relayer ATA is known to already exist for this mint.
    recentBlockHash: string;
    lookupTableAccount?: LookupTableAccount[]; // required for v0 txs that reference ALTs
    // default 0; when > 0, prepend a relayer→user SOL transfer (rent prefund). Kept as `number` (not a u64
    // string like `amount`/`gasPaymentValue`) because it is a small bounded value in the same category as
    // computeUnitLimit/computeUnitPrice — a rent prefund. Callers MUST keep it <= Number.MAX_SAFE_INTEGER
    // (2^53 - 1, ~9M SOL): far above any real prefund, but a `number` cannot represent a larger u64 exactly.
    fundUserLamports?: number;
    label?: string; // optional caller id; echoed in the matching batch result
};

// Sign one slot of a pre-built multi-sig tx (slot located by the pubkey derived from privateKey).
export type MultiSignerSignParams = {
    privateKey: string; // the user's base58 private key
    label?: string; // optional caller id; echoed in the matching batch result
    data: {
        type: 'multiSignerTx';
        unsignedTx: string; // pre-built multi-sig unsigned tx (base58/base64)
        encoding?: SolEncoding;
        recentBlockHash?: string; // optional: written to the tx before signing (Solana blockhash freshness)
    };
};

// Repoint the funder (create-ATA payer) of a buildTransfer output (JS-only frontend-bug workaround).
// Build-only, idempotent; sits between buildTransfer and buildGasless. The gas-station caller passes the
// relayer as `funder`.
export type MutateTransferFunderParams = {
    serializedTx: string; // a buildTransferTransaction output (base58/base64) with exactly one create-ATA
    funder: string; // new funder = the create-ATA payer (base58)
    encoding?: SolEncoding; // default base58; output == input
    label?: string; // optional caller id; echoed in the matching batch result
};

// Extract the bare serialized MESSAGE from a tx (signatures stripped). Build-only, no key.
export type ExtractMessageParams = {
    serializedTx: string; // signed / partial / unsigned tx (base58/base64)
    encoding?: SolEncoding; // default base58; output == input
    label?: string; // optional caller id; echoed in the matching batch result
};

// Single-sign result (mirrors the Go sign response { tx, txHash, signature }).
export type SolSignResult = {
    tx: string; // signed tx (full or partial), encoded per input
    txHash: string; // base58(signatures[0]) once fully signed; "" while partial
    signature: string; // this call's 64-byte ed25519 signature, base58
};

// Per-item batch result. Same order as the input array (1:1; failures kept in place).
// `label` echoed when the input item set one. `txHash`/`signature` are populated by sign only.
export type SolBatchResult = {
    label?: string;
    tx?: string; // success (build → unsigned tx; sign → signed tx)
    txHash?: string; // sign only
    signature?: string; // sign only
    error?: string; // failure
};
