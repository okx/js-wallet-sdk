import {
    BaseWallet,
    buildCommonSignMsg,
    DerivePriKeyParams,
    GenPrivateKeyError,
    GetDerivedPathParam,
    jsonStringifyUniform,
    NewAddressData,
    NewAddressError,
    NewAddressParams,
    SignCommonMsgParams,
    SignTxError,
    ValidAddressError,
    SignTxParams,
    ValidAddressData,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    VerifyMessageParams,
    base,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { bip32, bip39 } from '@okxweb3/crypto-lib';

import {
    CalculateContractAddressFromHash,
    ContractCall,
    computeHashOnElements,
    constants,
    CreateContractCall,
    CreateMultiContractCall,
    CreateSignedDeployAccountTx,
    CreateTransferTx,
    CreateUpgradeAccountTx,
    DeployAccountContractPayload,
    ec,
    GetRandomPrivateKey,
    modPrivateKey,
    signMessage,
    signMessageWithTypeData,
    TypedData,
    validateAndParseAddress,
    verifyMessage,
    WeierstrassSignatureType,
} from './index';
import { hexToDecimalString } from './lib/utils/num';
import { estimateFeeToBounds } from './lib/utils/stark';
import { ZERO } from './lib/global/constants';
import { CairoVersion } from './lib/types';
import {
    accountClassHash,
    Cairo1AccountClassHash,
    ProxyAccountClassHash,
} from './constants';

export type StarknetTransactionType =
    | 'transfer'
    | 'deploy_account'
    | 'contract_call'
    | 'multi_contract_call'
    | 'upgrade_account';

export const InvalidAccountClassHashError = `${SignTxError}: invalid account class hash`;
export const AddressKeyMismatchError = `${SignTxError}: from address does not match private key`;
export const InvalidUpgradeAccountError = `${SignTxError}: invalid upgrade account request`;

export type StarknetResourceBounds = {
    l1_gas: {
        max_amount: string;
        max_price_per_unit: string;
    };
    l2_gas: {
        max_amount: string;
        max_price_per_unit: string;
    };
    l1_data_gas: {
        max_amount: string;
        max_price_per_unit: string;
    };
};

export type StarknetResourceBoundsRPC = {
    l1_gas_consumed: string;
    l1_gas_price: string;
    l1_data_gas_consumed: string;
    l1_data_gas_price: string;
    l2_gas_consumed: string;
    l2_gas_price: string;
};

export function resourceBoundsFromRPC(
    rb: StarknetResourceBoundsRPC
): StarknetResourceBounds {
    const toHex = (val: string) => '0x' + BigInt(val).toString(16);
    return {
        l1_gas: {
            max_amount: toHex(rb.l1_gas_consumed),
            max_price_per_unit: toHex(rb.l1_gas_price),
        },
        l1_data_gas: {
            max_amount: toHex(rb.l1_data_gas_consumed),
            max_price_per_unit: toHex(rb.l1_data_gas_price),
        },
        l2_gas: {
            max_amount: toHex(rb.l2_gas_consumed),
            max_price_per_unit: toHex(rb.l2_gas_price),
        },
    };
}

export type StarknetSignData = {
    type: StarknetTransactionType;
    // On-chain class hash of the sender (starknet_getClassHashAt), passed through as is.
    // Only for transfer / contract_call / multi_contract_call / upgrade_account; it selects
    // the Cairo0/Cairo1 __execute__ calldata. When the property is absent, invoke defaults
    // to Cairo0 for legacy callers; upgrade_account requires it.
    accountClassHash?: string;
    nonce: string;
    resourceBounds?: StarknetResourceBoundsRPC;
    chainId?: constants.StarknetChainId;
    transferData?: {
        contractAddress: string;
        from: string;
        to: string;
        amount: string;
    };
    deployAccountData?: DeployAccountContractPayload;
    contractCallData?: {
        contractAddress: string;
        from: string;
        functionName: string;
        callData: string[];
    };
    multiContractCallData?: {
        from: string;
        calls: ContractCall[];
    };
    upgradeAccountData?: {
        from: string;
    };
};

// Known OKX account classes and the __execute__ calldata version each one selects.
// For the supported proxy address A, both known Cairo0 class-hash inputs select Cairo0
// calldata. This does not add support for directly deployed OKXAccountClassHashCairo0 accounts.
const ACCOUNT_CLASS_CAIRO_VERSIONS: [bigint, CairoVersion][] = [
    [BigInt(ProxyAccountClassHash), '0'],
    [BigInt(accountClassHash), '0'],
    [BigInt(Cairo1AccountClassHash), '1'],
];

// Maps a class hash to its Cairo version by numeric value (so 0x/0X, case and leading
// zeros do not matter). Returns undefined for anything else: non-strings, empty, malformed
// hex, zero and unknown classes are rejected, never treated as Cairo0.
function resolveAccountClassHash(classHash: unknown): CairoVersion {
    if (typeof classHash !== 'string' || !/^0[xX]0*[0-9a-fA-F]{1,64}$/.test(classHash)) {
        return undefined;
    }
    const value = BigInt('0x' + classHash.slice(2));
    const known = ACCOUNT_CLASS_CAIRO_VERSIONS.find(([hash]) => hash === value);
    return known ? known[1] : undefined;
}

// Binds the sender to the signing key: from must equal the legacy proxy address A
// derived from the key (numeric comparison, so padding and case do not matter).
// It never infers A0/A1.
function isAddressOfKey(from: unknown, pri: string): boolean {
    if (typeof from !== 'string' || !/^0x[0-9a-fA-F]+$/.test(from)) {
        return false;
    }
    const expected = CalculateContractAddressFromHash(
        ec.starkCurve.getStarkKey(pri)
    );
    return BigInt(from) === BigInt(expected);
}

function validateHexString(value: string) {
    if (!value) {
        return false;
    }
    const hexStr = value.toLowerCase().startsWith('0x')
        ? value.substring(2).toLowerCase()
        : value.toLowerCase();
    if (hexStr.length === 0) {
        return false;
    }
    if (!hexStr.match(/^[0-9A-Fa-f]*$/)) {
        return false;
    }
    return true;
}

function checkPrivateKey(privateKeyHex: string): boolean {
    if (!validateHexString(privateKeyHex)) {
        return false;
    }
    const keyBytes = base.fromHex(privateKeyHex.toLowerCase());
    if (keyBytes.length < 25 || keyBytes.length > 33) {
        return false;
    }
    // The signing scalar is the key reduced mod N (see modPrivateKey), so the key must
    // not be a multiple of N: those reduce to 0, which is not a valid scalar. Keys above
    // N stay acceptable — their reduction is a valid scalar and is applied consistently
    // across address derivation and signing. An all-zero byte check is not enough here,
    // since a zero-padded hex string can also encode N, 2N, ...
    const key = BigInt(`0x${base.toHex(keyBytes)}`);
    return key % ec.starkCurve.CURVE.n !== BigInt(0);
}

export class StarknetWallet extends BaseWallet {
    /**
     * Generates a cryptographically random STARK curve private key.
     *
     * @returns `0x`-prefixed 64-character hex-encoded private key string (32 bytes, below curve order)
     */
    getRandomPrivateKey(): Promise<any> {
        return GetRandomPrivateKey();
    }

    /**
     * Returns the BIP44 HD derivation path for Starknet at the given account index.
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. `"m/44'/9004'/0'/0/0"`
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/9004'/0'/0/${param.index}`;
    }

    /**
     * Derives a Starknet private key from a BIP39 mnemonic using the two-step ETH-seed approach.
     *
     * Derives an intermediate ETH key at `m/44'/60'/0'/0/0`, uses its private key as a seed,
     * then derives a child key at `param.hdPath`, and applies `grindKey` to produce a valid STARK field element.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase (12 or 24 words)
     * @param param.hdPath - BIP44 HD path for the Starknet child key, e.g. `"m/44'/9004'/0'/0/0"`
     * @returns `0x`-prefixed hex-encoded STARK private key string; rejects with `GenPrivateKeyError` on failure
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        return bip39
            .mnemonicToSeedV2(param.mnemonic)
            .then((masterSeed: Buffer) => {
                // Derived ETH seed
                let ethKey = bip32.fromSeedV2(masterSeed, "m/44'/60'/0'/0/0");
                if (!ethKey.privateKey) {
                    return Promise.reject(GenPrivateKeyError);
                }
                let starkKey = Buffer.from(ethKey.privateKey);
                // Derived StarkNet seed
                let childKey = bip32.fromSeedV2(starkKey, param.hdPath);
                if (childKey.privateKey) {
                    let hdKey = base.toHex(childKey.privateKey);
                    let privateKey = ec.starkCurve.grindKey(hdKey);
                    return Promise.resolve(`0x${privateKey}`);
                } else {
                    return Promise.reject(GenPrivateKeyError);
                }
            })
            .catch((e) => {
                return Promise.reject(GenPrivateKeyError);
            });
    }

    // This is old implementation, please use getDerivedPrivateKey instead.
    /**
     * Derives a Starknet private key from a BIP39 mnemonic using the legacy (non-V2) seed derivation.
     *
     * Derives an intermediate ETH key at `m/44'/60'/0'/0/0`, uses its private key as a seed,
     * then derives a child key at `param.hdPath`, and applies `grindKey` to produce a valid STARK field element.
     * Prefer `getDerivedPrivateKey` for new integrations.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase (12 or 24 words)
     * @param param.hdPath - BIP44 HD path for the Starknet child key, e.g. `"m/44'/9004'/0'/0/0"`
     * @returns `0x`-prefixed hex-encoded STARK private key string; rejects with `GenPrivateKeyError` on failure
     */
    async getDerivedPrivateKeyOld(param: DerivePriKeyParams): Promise<any> {
        return bip39
            .mnemonicToSeed(param.mnemonic)
            .then((masterSeed: Buffer) => {
                // Derived ETH seed
                let ethKey = bip32
                    .fromSeed(masterSeed)
                    .derivePath("m/44'/60'/0'/0/0");
                if (!ethKey.privateKey) {
                    return Promise.reject(GenPrivateKeyError);
                }
                let starkKey = Buffer.from(ethKey.privateKey);
                // Derived StarkNet seed
                let childKey = bip32
                    .fromSeed(starkKey)
                    .derivePath(param.hdPath);
                if (childKey.privateKey) {
                    let hdKey = base.toHex(childKey.privateKey);
                    let privateKey = ec.starkCurve.grindKey(hdKey);
                    return Promise.resolve(`0x${privateKey}`);
                } else {
                    return Promise.reject(GenPrivateKeyError);
                }
            })
            .catch((e) => {
                return Promise.reject(GenPrivateKeyError + ':' + e);
            });
    }

    /**
     * Derives the Starknet account address and Stark public key from a private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - `0x`-prefixed hex-encoded STARK private key (25–33 decoded bytes); validated before use
     * @returns Object `{ address: string, publicKey: string }` where `address` is the computed contract address
     *          and `publicKey` is the `0x`-prefixed Stark key derived via `getStarkKey`; rejects with `NewAddressError` on failure
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        if (!checkPrivateKey(param.privateKey)) {
            throw new Error('invalid key');
        }
        try {
            const pri = modPrivateKey(param.privateKey);
            const pub = ec.starkCurve.getStarkKey(pri);
            const address = CalculateContractAddressFromHash(pub);
            let data: NewAddressData = {
                address: address,
                publicKey: pub,
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates a Starknet private key.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex string to validate; must be a valid hex string with 25–33 decoded bytes and not all-zero
     * @returns Object `{ isValid: boolean, privateKey: string }` where `isValid` is `true` if the key passes all checks
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = checkPrivateKey(param.privateKey);
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Signs a Starknet v3 transaction (INVOKE or DEPLOY_ACCOUNT) using the STARK curve.
     *
     * @param param - Signing parameters
     * @param param.privateKey - `0x`-prefixed hex-encoded STARK curve field element (25–33 bytes after decode); `modPrivateKey` is applied internally before signing
     * @param param.data - Transaction data; the `type` field selects the transaction variant
     * @param param.data.type - One of `'transfer'`, `'deploy_account'`, `'contract_call'`, `'multi_contract_call'`, `'upgrade_account'`
     * @param param.data.accountClassHash - The sender's on-chain class hash (from `starknet_getClassHashAt`), passed through unchanged; selects the `__execute__` calldata format.
     *        OKX proxy / OKX Cairo0 account class → Cairo0, OKX Cairo1 account class → Cairo1 (compared numerically).
     *        For the supported proxy address A, both known Cairo0 class-hash inputs select Cairo0 calldata.
     *        This does not add support for directly deployed OKXAccountClassHashCairo0 accounts.
     *        Optional for invoke types (only an absent property defaults to Cairo0); required and must resolve to Cairo0 for `upgrade_account`; ignored for `deploy_account`.
     *        Any other value (unknown or zero hash, malformed hex, non-string, `null`, `''`, explicit `undefined`) rejects with `InvalidAccountClassHashError`
     * @param param.data.nonce - Account nonce as a hex or decimal string (must be `'0x0'` for `deploy_account`)
     * @param param.data.chainId - Starknet chain ID (default: `SN_MAIN = '0x534e5f4d41494e'`); use `SN_SEPOLIA` for testnet
     * @param param.data.resourceBounds - RPC-format fee bounds (decimal/hex strings from the node); converted to v3 resource bounds internally; omit to use zero-bound placeholders
     * @param param.data.transferData - Required when `type === 'transfer'`; `amount` is a decimal string of the full u256 value in fri (STRK) or wei (ETH)
     * @param param.data.contractCallData - Required when `type === 'contract_call'`; `functionName` is the raw string (not pre-hashed)
     * @param param.data.multiContractCallData - Required when `type === 'multi_contract_call'`; all calls execute atomically
     * @param param.data.upgradeAccountData - Required when `type === 'upgrade_account'`; only `from` (address A) is accepted. Builds the A0 -> A1 self-call
     *        `upgrade(Cairo1AccountClassHash, [0])` with Cairo0 outer calldata; the target class and calldata are fixed by the SDK
     *
     * For every invoke type, `from` must equal the legacy proxy address derived from the private key, otherwise rejects with `AddressKeyMismatchError`.
     * @returns Object with `txId` (Poseidon transaction hash, `0x`-prefixed hex) and `signature` (JSON string of the signed transaction payload)
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            const data: StarknetSignData = param.data;
            if (data.nonce === undefined) {
                return Promise.reject(SignTxError);
            }
            const nonce = data.nonce;
            const chain_id = data.chainId || constants.StarknetChainId.SN_MAIN;
            let resourceBounds = estimateFeeToBounds(ZERO);
            if (data.resourceBounds) {
                resourceBounds = resourceBoundsFromRPC(data.resourceBounds);
            }

            const pri = modPrivateKey(param.privateKey);

            // Only a missing property falls back to Cairo0; an explicit undefined/null/""
            // goes through resolveAccountClassHash and is rejected.
            const hasClassHash = Object.prototype.hasOwnProperty.call(
                data,
                'accountClassHash'
            );
            let cairoVersion: CairoVersion = '0';
            if (data.type != 'deploy_account' && hasClassHash) {
                cairoVersion = resolveAccountClassHash(data.accountClassHash);
                if (cairoVersion === undefined) {
                    return Promise.reject(InvalidAccountClassHashError);
                }
            }

            if (data.type == 'transfer' && data.transferData !== undefined) {
                const contractAddress = data.transferData.contractAddress;
                const from = data.transferData.from;
                const to = data.transferData.to;
                const amount = data.transferData.amount;

                // Validate toAddress for transfers
                const validation = await this.validAddress({ address: to });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (!isAddressOfKey(from, pri)) {
                    return Promise.reject(AddressKeyMismatchError);
                }

                const tx = await CreateTransferTx(
                    contractAddress,
                    from,
                    to,
                    amount,
                    nonce,
                    resourceBounds,
                    chain_id,
                    pri,
                    cairoVersion
                );
                return Promise.resolve(tx);
            } else if (data.type == 'deploy_account') {
                const tx = await CreateSignedDeployAccountTx(
                    resourceBounds,
                    chain_id,
                    pri
                );
                return Promise.resolve(tx);
            } else if (
                data.type == 'contract_call' &&
                data.contractCallData !== undefined
            ) {
                const contractAddress = data.contractCallData.contractAddress;
                const from = data.contractCallData.from;
                const functionName = data.contractCallData.functionName;
                const callData = data.contractCallData.callData;
                if (!isAddressOfKey(from, pri)) {
                    return Promise.reject(AddressKeyMismatchError);
                }
                const tx = await CreateContractCall(
                    contractAddress,
                    from,
                    functionName,
                    callData,
                    nonce,
                    resourceBounds,
                    chain_id,
                    pri,
                    cairoVersion
                );
                return Promise.resolve(tx);
            } else if (
                data.type == 'multi_contract_call' &&
                data.multiContractCallData !== undefined
            ) {
                const from = data.multiContractCallData.from;
                const calls = data.multiContractCallData.calls;
                if (!isAddressOfKey(from, pri)) {
                    return Promise.reject(AddressKeyMismatchError);
                }
                const tx = await CreateMultiContractCall(
                    from,
                    calls,
                    nonce,
                    resourceBounds,
                    chain_id,
                    pri,
                    cairoVersion
                );
                return Promise.resolve(tx);
            } else if (
                data.type == 'upgrade_account' &&
                data.upgradeAccountData !== undefined
            ) {
                // The upgrade needs a Cairo0 class hash, so the field is required; Cairo1
                // means already upgraded. For the supported proxy address A, both
                // known Cairo0 class-hash inputs select Cairo0 calldata. This does not add
                // support for directly deployed OKXAccountClassHashCairo0 accounts. Nothing
                // besides `from` is accepted, so the target cannot be overridden.
                const upgradeData = data.upgradeAccountData;
                if (
                    !hasClassHash ||
                    cairoVersion !== '0' ||
                    Object.keys(upgradeData).some((key) => key !== 'from')
                ) {
                    return Promise.reject(InvalidUpgradeAccountError);
                }
                if (!isAddressOfKey(upgradeData.from, pri)) {
                    return Promise.reject(AddressKeyMismatchError);
                }
                const tx = await CreateUpgradeAccountTx(
                    nonce,
                    resourceBounds,
                    chain_id,
                    pri
                );
                return Promise.resolve(tx);
            }
            return Promise.reject(SignTxError);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Validates a Starknet address.
     *
     * @param param - Validation parameters
     * @param param.address - Address string to validate; must start with `'0x'`, be longer than 50 characters, and parse without error via `validateAndParseAddress`
     * @returns Object `{ isValid: boolean, address: string }` where `isValid` is `true` if all checks pass
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        let isValid: boolean;
        try {
            validateAndParseAddress(param.address);
            isValid =
                param.address.startsWith('0x') && param.address.length > 50;
        } catch (e) {
            isValid = false;
        }

        let data: ValidAddressData = {
            isValid: isValid,
            address: param.address,
        };
        return Promise.resolve(data);
    }

    /**
     * Signs a raw hex message or StarkNet typed-data (EIP-712-style) using the STARK curve.
     *
     * @param param - Signing parameters
     * @param param.privateKey - `0x`-prefixed hex-encoded STARK curve field element (25–33 bytes after decode)
     * @param param.data - Message payload
     * @param param.data.message - Either a `0x`-prefixed hex string (signed as a raw felt252) or a `TypedData` object (domain-separated hash per StarkNet typed-data spec); non-hex plain strings return `undefined`
     * @returns Object `{ signature: { r: bigint, s: bigint, recovery: number }, hash: string, publicKey }` where `hash` is the `0x`-prefixed Pedersen/typed-data hash that was signed
     */
    async signMessage(param: SignTxParams): Promise<any> {
        if (!param.privateKey) {
            return Promise.reject(`${InvalidPrivateKeyError}: cannot be empty`);
        }
        const { isValid } = await this.validPrivateKey({
            privateKey: param.privateKey,
        });
        if (!isValid) {
            return Promise.reject(
                `${InvalidPrivateKeyError}: not valid private key`
            );
        }
        try {
            const pri = modPrivateKey(param.privateKey);
            if (typeof param.data.message === 'string') {
                const msg = param.data.message;
                if (msg.startsWith('0x')) {
                    const signature = await signMessage(msg, pri);
                    const sig = signature.signature;
                    const sigSES = {
                        signature: {
                            r: sig.r,
                            s: sig.s,
                            recovery: sig.recovery,
                        },
                        hash: signature.hash,
                        publicKey: signature.publicKey,
                    };
                    return Promise.resolve(sigSES);
                }
            } else {
                const typedDataValidate: TypedData = param.data.message;
                const signature = await signMessageWithTypeData(
                    typedDataValidate,
                    pri
                );
                const sig = signature.signature as WeierstrassSignatureType;
                const sigSES = {
                    signature: {
                        r: sig.r,
                        s: sig.s,
                        recovery: sig.recovery,
                    },
                    hash: signature.hash,
                    publicKey: signature.publicKey,
                };
                return Promise.resolve(sigSES);
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }
    /**
     * Signs a wallet identity message using Pedersen hash over the STARK curve and returns a hex-encoded JSON result.
     *
     * The message is either a raw `text` string or a wallet-identity payload built from `walletId` + the account public key.
     * The data is magic-hashed (`base.magicHash`), split into two 128-bit chunks, and hashed with Pedersen (`computeHashOnElements`) before signing with `ec.starkCurve.sign`.
     *
     * @param params - Signing parameters (`SignCommonMsgParams`)
     * @param params.privateKey - `0x`-prefixed hex-encoded STARK curve field element (25–33 bytes after decode)
     * @param params.message - Either `{ text: string }` to sign an arbitrary string, or `{ walletId: string }` to sign a wallet-identity message derived from the account public key and the given wallet ID
     * @returns Hex-encoded UTF-8 JSON string containing `publicKey`, `publicKeyY`, `signedDataR`, `signedDataS` (all as lowercase hex strings without `0x` prefix)
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        let data;
        if (params.message.text) {
            data = params.message.text;
        } else {
            let addr = await this.getNewAddress({
                privateKey: params.privateKey,
            });
            if (addr.publicKey.startsWith('0x')) {
                addr.publicKey = addr.publicKey.substring(2);
            }
            data = buildCommonSignMsg(addr.publicKey, params.message.walletId);
        }
        let msgHash = base.magicHash(data);
        let msgHashFirst = msgHash.slice(0, 16);
        let msgHashEnd = msgHash.slice(16);
        let hash = computeHashOnElements([
            hexToDecimalString(base.toHex(msgHashFirst)),
            hexToDecimalString(base.toHex(msgHashEnd)),
        ]);
        if (hash.startsWith('0x')) {
            hash = hash.substring(2);
        }
        const pri = modPrivateKey(params.privateKey);
        let sig = ec.starkCurve.sign(hash, pri);
        let point = ec.starkCurve.ProjectivePoint.fromHex(
            base.toHex(ec.starkCurve.getPublicKey(pri))
        );
        let res = {
            publicKey: point.x.toString(16),
            publicKeyY: point.y.toString(16),
            signedDataR: sig.r.toString(16),
            signedDataS: sig.s.toString(16),
        };
        return Promise.resolve(
            base.toHex(base.toUtf8(jsonStringifyUniform(res)))
        );
    }

    /**
     * Verifies a STARK curve signature against a message hash and public key.
     *
     * @param param - Verification parameters
     * @param param.data.signature - STARK curve signature (Weierstrass `{ r, s }` or Uint8Array/hex string)
     * @param param.data.hash - Message hash that was signed (Uint8Array or hex string)
     * @param param.data.publicKey - Signer's public key (Uint8Array or hex string)
     * @returns `true` if the signature is valid for the given hash and public key, `false` otherwise
     */
    verifyMessage(param: VerifyMessageParams): Promise<any> {
        try {
            const sig = param.data.signature;
            const hash = param.data.hash;
            const publicKey = param.data.publicKey;

            return Promise.resolve(verifyMessage(sig, hash, publicKey));
        } catch (e) {
            return Promise.reject(e);
        }
    }
}
