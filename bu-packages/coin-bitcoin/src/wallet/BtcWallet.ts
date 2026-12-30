import {
    BaseWallet,
    CalcTxHashError,
    CalcTxHashParams,
    cloneObject,
    convert2Number,
    DerivePathError,
    DerivePriKeyParams,
    EstimateFeeError,
    GenPrivateKeyError,
    GetAddressParams,
    GetDerivedPathParam,
    GetHardwareRawTransactionError,
    GetMpcRawTransactionError,
    GetMpcTransactionError,
    InvalidPrivateKeyError,
    jsonStringifyUniform,
    MpcMessageParam,
    MpcRawTransactionData,
    MpcRawTransactionParam,
    MpcTransactionParam,
    NewAddressData,
    NewAddressError,
    NewAddressParams,
    secp256k1SignTest,
    segwitType,
    SignCommonMsgParams,
    SignMsgError,
    SignTxError,
    SignTxParams,
    SignType,
    TypedMessage,
    ValidAddressData,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    validSignedTransactionError,
    ValidSignedTransactionParams,
    VerifyMessageParams,
} from '@okxweb3/coin-base';
import { bip32, bip39 } from '@okxweb3/crypto-lib';
import { base } from '@okxweb3/coin-base';
import * as bitcoin from '../index';
import { DeriveContextHashParams } from '../type';
import { deriveContextHashFromMnemonic, deriveContextHashFromPrivateKey } from '../deriveContextHash';

import {
    AtomicalTestWallet,
    AtomicalWallet,
    networks,
    RuneTestWallet,
    RuneWallet,
    RuneMainWallet,
    RuneMainTestWallet,
    psbtDecode,
    privateKeyFromWIF,
} from '../index';

export const BITCOIN_MESSAGE_ECDSA = 0;
export const BITCOIN_MESSAGE_BIP0322_SIMPLE = 1;

export class BtcWallet extends BaseWallet {
    network() {
        return bitcoin.networks.bitcoin;
    }

    /**
     * Derives the BIP44 HD path for a given account index and optional SegWit type.
     *
     * @param param - Derivation parameters
     * @param param.index - Account index (0-based); required
     * @param param.segwitType - Optional SegWit variant; omit for Legacy (m/44'), SEGWIT_NESTED/SEGWIT_NATIVE for m/84', SEGWIT_NESTED_49 for m/49', SEGWIT_TAPROOT for m/86'
     * @returns BIP44 path string, e.g. "m/44'/0'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        if (!param.segwitType) {
            // normal address
            return `m/44'/0'/0'/0/${param.index}`;
        }

        if (param.segwitType == segwitType.SEGWIT_NESTED) {
            return `m/84'/0'/0'/0/${param.index}`;
        } else if (param.segwitType == segwitType.SEGWIT_NESTED_49) {
            return `m/49'/0'/0'/0/${param.index}`;
        } else if (param.segwitType == segwitType.SEGWIT_NATIVE) {
            return `m/84'/0'/0'/0/${param.index}`;
        } else if (param.segwitType == segwitType.SEGWIT_TAPROOT) {
            return `m/86'/0'/0'/0/${param.index}`;
        } else {
            return Promise.reject(DerivePathError);
        }
    }

    async validPrivateKey(param: ValidPrivateKeyParams) {
        let isValid: boolean;
        try {
            const { version } = bitcoin.wif.decode(param.privateKey);
            isValid = version === this.network().wif;
        } catch (e) {
            isValid = false;
        }
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    /**
     * Derives a Bitcoin address and public key from a WIF private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - WIF-encoded secp256k1 private key; required
     * @param param.addressType - Address format: 'Legacy' (P2PKH, default), 'segwit_native' (P2WPKH, bech32),
     *   'segwit_nested' (P2SH-P2WPKH), or 'segwit_taproot' (P2TR, bech32m)
     * @returns Object with shape `{ address: string, publicKey: string, compressedPublicKey: string }`;
     *   for segwit_taproot, publicKey is the 32-byte x-only key (hex); compressedPublicKey is always the 33-byte compressed key (hex)
     */
    // SegWit, a compatibility upgrade to the Bitcoin protocol, separates signature data from Bitcoin transactions.
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            let network = this.network();
            let privateKey = param.privateKey;
            // addressType = "Legacy" | "segwit_native" | "segwit_p2sh"
            const addressType = param.addressType || 'Legacy';
            const publicKey = bitcoin.wif2Public(privateKey, network);
            let address: string | undefined;
            if (addressType === 'Legacy') {
                // legacy address: start with `1`,  encoded to base58
                const result = bitcoin.payments.p2pkh({
                    pubkey: publicKey,
                    network,
                });
                address = result.address;
            } else if (addressType === 'segwit_native') {
                // native segwit address: start with `bc1`, encoded to bech32
                const result = bitcoin.payments.p2wpkh({
                    pubkey: publicKey,
                    network,
                });
                address = result.address;
            } else if (addressType === 'segwit_nested') {
                // nested segwit address: using p2sh, start with `3`, encoded to base58
                const result = bitcoin.payments.p2sh({
                    redeem: bitcoin.payments.p2wpkh({
                        pubkey: publicKey,
                        network,
                    }),
                });
                address = result.address;
            } else if (addressType === 'segwit_taproot') {
                // taproot address, encoded in bech32m
                const result = bitcoin.payments.p2tr({
                    internalPubkey: publicKey.slice(1),
                    network,
                });
                address = result.address;
            }

            let data: NewAddressData = {
                address: address || '',
                publicKey: base.toHex(
                    addressType === 'segwit_taproot'
                        ? publicKey.slice(1)
                        : publicKey
                ),
                compressedPublicKey: base.toHex(publicKey),
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates whether a Bitcoin address is valid for this network, optionally checking the address type.
     *
     * @param param - Validation parameters
     * @param param.address - Bitcoin address string to validate; required
     * @param param.addressType - Optional expected address type ('Legacy', 'segwit_native', 'segwit_nested', 'segwit_taproot');
     *   if provided, the address must match this type to be considered valid
     * @returns Object with shape `{ isValid: boolean, address: string }`
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        let isValid = false;
        let network = this.network();
        try {
            let outputScript = bitcoin.address.toOutputScript(
                param.address,
                network
            );
            if (outputScript) {
                isValid = true;
            }
        } catch (e) {}
        if (param.addressType) {
            isValid =
                param.addressType ===
                bitcoin.getAddressType(param.address, network);
        }
        let data: ValidAddressData = {
            isValid: isValid,
            address: param.address,
        };
        return Promise.resolve(data);
    }

    /**
     * Signs a Bitcoin transaction, dispatching to the appropriate handler based on param.data.type.
     *
     * @param param - Signing parameters
     * @param param.privateKey - WIF-encoded secp256k1 private key (e.g. "KwTqEP5swztao5UdMWpxaAGtvmvQFjYGe1UDyrsZxjkLX9KVpN36"). Required for all
     *   types except MPC variants (types 21–26) which accept publicKey + pre-computed signature instead.
     * @param param.data - Transaction data. The shape depends on param.data.type (see BtcXrcTypes):
     * @param param.data.type - Dispatch key from BtcXrcTypes enum. Omit or set to 0 for a regular UTXO transfer.
     *   - 0 (default): regular UTXO transfer. param.data must contain inputs, outputs, address, and feePerB.
     *   - 1 (INSCRIBE): BRC-20/ordinals inscription. Returns { commitTx, revealTxs, commitTxFee, revealTxFees, commitAddrs }.
     *   - 2 (PSBT): sign a PSBT. param.data.psbt is a base64 or hex-encoded PSBT string.
     *   - 3 (PSBT_KEY_SCRIPT_PATH): Taproot key-path + script-path PSBT spend.
     *   - 4 (PSBT_KEY_SCRIPT_PATH_BATCH): Batch of Taproot key/script-path PSBT spends.
     *   - 21–26 (PSBT_MPC_*): MPC PSBT variants — accept publicKey + signature(s), no private key.
     *   - 101 (SRC20): SRC-20 inscription.
     *   - 102 (RUNE): Rune (ordinals protocol).
     *   - 103 (RUNEMAIN): Rune main protocol.
     *   - 104 (PSBT_DECODE): Decode a PSBT hex without signing, returns decoded inputs array.
     *   - 114 (ARC20): ARC-20 / Atomicals.
     * @param param.data.inputs - (type=0) Array of UTXOs to spend. Each input requires txId, vOut, amount (satoshis).
     *   For SegWit/Taproot inputs, amount is mandatory.
     * @param param.data.outputs - (type=0) Array of recipients. Each output requires address and amount (satoshis).
     * @param param.data.address - (type=0) Change address.
     * @param param.data.feePerB - (type=0) Fee rate in sat/vB (satoshis per virtual byte).
     * @param param.data.psbt - (type=2/3) Base64 or hex-encoded PSBT string.
     * @returns Signed transaction hex string for regular transfers; base64-encoded PSBT for PSBT types;
     *   decoded input array for type=104; or a type-specific result object for inscription/rune types.
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        const type = param.data.type || 0;
        if (type === bitcoin.BtcXrcTypes.INSCRIBE) {
            // inscribe
            try {
                return Promise.resolve(
                    bitcoin.inscribe(this.network(), param.data)
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT) {
            // psbt
            try {
                return Promise.resolve(
                    bitcoin.psbtSign(
                        param.data.psbt,
                        param.privateKey,
                        this.network()
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_DECODE) {
            // psbt_decode
            try {
                return Promise.resolve(
                    bitcoin.psbtDecode(param.data.psbt, this.network())
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_MPC_UNSIGNED_LIST) {
            try {
                return Promise.resolve(
                    bitcoin.generateMPCUnsignedListingPSBT(
                        param.data.psbt,
                        param.data.publicKey,
                        this.network()
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_MPC_SIGNED_LIST) {
            try {
                return Promise.resolve(
                    bitcoin.generateMPCSignedListingPSBT(
                        param.data.psbt,
                        param.data.publicKey,
                        param.data.signature,
                        this.network()
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_MPC_UNSIGNED_BUY) {
            try {
                return Promise.resolve(
                    bitcoin.generateMPCUnsignedBuyingPSBT(
                        param.data.psbt,
                        param.data.publicKey,
                        this.network(),
                        param.data.batchSize
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_MPC_SIGNED_BUY) {
            try {
                return Promise.resolve(
                    bitcoin.generateMPCSignedBuyingTx(
                        param.data.psbt,
                        param.data.publicKey,
                        param.data.signatureList,
                        this.network(),
                        param.data.batchSize
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_MPC_UNSIGNED) {
            try {
                return Promise.resolve(
                    bitcoin.generateMPCUnsignedPSBT(
                        param.data.psbt,
                        param.data.publicKey,
                        this.network()
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_MPC_SIGNED) {
            try {
                return Promise.resolve(
                    bitcoin.generateMPCSignedPSBT(
                        param.data.psbt,
                        param.data.publicKey,
                        param.data.signatureList,
                        this.network()
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_KEY_SCRIPT_PATH) {
            // psbt key-path and script-path spend
            try {
                return Promise.resolve(
                    bitcoin.signPsbtWithKeyPathAndScriptPath(
                        param.data.psbt,
                        param.privateKey,
                        this.network(),
                        {
                            autoFinalized: param.data.autoFinalized,
                            toSignInputs: param.data.toSignInputs,
                        }
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_KEY_SCRIPT_PATH_BATCH) {
            // batch of psbt key-path and script-path spend
            try {
                return Promise.resolve(
                    bitcoin.signPsbtWithKeyPathAndScriptPathBatch(
                        param.data.psbtHexs,
                        param.privateKey,
                        this.network(),
                        param.data.options
                    )
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.SRC20) {
            // src20
            try {
                return Promise.resolve(
                    bitcoin.srcInscribe(this.network(), param.data)
                );
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.RUNE) {
            // rune
            try {
                let wallet = new RuneWallet();
                if (this.network() === networks.testnet) {
                    wallet = new RuneTestWallet();
                }
                return Promise.resolve(wallet.signTransaction(param));
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.RUNEMAIN) {
            // rune
            try {
                let wallet = new RuneMainWallet();
                if (this.network() === networks.testnet) {
                    wallet = new RuneMainTestWallet();
                }
                return Promise.resolve(wallet.signTransaction(param));
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.ARC20) {
            // arc20
            try {
                let wallet = new AtomicalWallet();
                if (this.network() === networks.testnet) {
                    wallet = new AtomicalTestWallet();
                }
                return Promise.resolve(wallet.signTransaction(param));
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else if (type === bitcoin.BtcXrcTypes.PSBT_RUNEMAIN) {
            // psbt runes main
            try {
                let wallet = new RuneMainWallet();
                if (this.network() === networks.testnet) {
                    wallet = new RuneMainTestWallet();
                }
                return Promise.resolve(wallet.buildPsbt(param));
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else {
            let txHex = null;
            try {
                const privateKey = param.privateKey;
                const utxoTx = convert2UtxoTx(param.data);
                txHex = bitcoin.signBtc(utxoTx, privateKey, this.network());
                return Promise.resolve(txHex);
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        }
    }

    /**
     * Generates a cryptographically random WIF-encoded Bitcoin private key.
     *
     * @returns WIF-encoded secp256k1 private key string (e.g. "KwTqEP5swztao5UdMWpxaAGtvmvQFjYGe1UDyrsZxjkLX9KVpN36")
     */
    getRandomPrivateKey(): Promise<any> {
        try {
            let network = this.network();
            while (true) {
                const privateKey = base.randomBytes(32);
                if (secp256k1SignTest(privateKey)) {
                    const wif = bitcoin.private2Wif(privateKey, network);
                    return Promise.resolve(wif);
                }
            }
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives a WIF-encoded Bitcoin private key from a BIP39 mnemonic and HD path.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase (12 or 24 words); required
     * @param param.hdPath - BIP44 HD derivation path (e.g. "m/44'/0'/0'/0/0"); required
     * @returns WIF-encoded secp256k1 private key string
     */
    getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        let network = this.network();
        return bip39
            .mnemonicToSeedV2(param.mnemonic)
            .then((masterSeed) => {
                let childKey = bip32.fromSeedV2(masterSeed, param.hdPath);
                if (!childKey.privateKey) {
                    return Promise.reject(GenPrivateKeyError);
                }
                const wif = bitcoin.private2Wif(
                    Buffer.from(childKey.privateKey),
                    network
                );
                return Promise.resolve(wif);
            })
            .catch((e) => {
                return Promise.reject(GenPrivateKeyError);
            });
    }

    /**
     * Derives one or more Bitcoin addresses from a hex-encoded compressed public key.
     *
     * @param param - Address derivation parameters
     * @param param.publicKey - Hex-encoded 33-byte compressed secp256k1 public key; required
     * @param param.addressType - Optional address type ('Legacy', 'segwit_nested', 'segwit_native', 'segwit_taproot');
     *   if omitted, returns an array of all three standard address types
     * @returns When addressType is specified: the address string for that type.
     *   When addressType is omitted: array of `{ addressType: string, address: string }` objects
     *   covering 'Legacy', 'segwit_nested', and 'segwit_native'.
     */
    getAddressByPublicKey(param: GetAddressParams): Promise<any> {
        try {
            const network = this.network();
            const publicKey = base.fromHex(param.publicKey);
            if (!param.addressType) {
                const addresses = [];
                addresses.push({
                    addressType: 'Legacy',
                    address: bitcoin.payments.p2pkh({
                        pubkey: publicKey,
                        network,
                    }).address,
                });
                addresses.push({
                    addressType: 'segwit_nested',
                    address: bitcoin.payments.p2sh({
                        redeem: bitcoin.payments.p2wpkh({
                            pubkey: publicKey,
                            network,
                        }),
                    }).address,
                });
                addresses.push({
                    addressType: 'segwit_native',
                    address: bitcoin.payments.p2wpkh({
                        pubkey: publicKey,
                        network,
                    }).address,
                });
                return Promise.resolve(addresses);
            } else if (param.addressType === 'Legacy') {
                return Promise.resolve(
                    bitcoin.payments.p2pkh({ pubkey: publicKey, network })
                        .address
                );
            } else if (param.addressType === 'segwit_nested') {
                return Promise.resolve(
                    bitcoin.payments.p2sh({
                        redeem: bitcoin.payments.p2wpkh({
                            pubkey: publicKey,
                            network,
                        }),
                    }).address
                );
            } else if (param.addressType === 'segwit_native') {
                return Promise.resolve(
                    bitcoin.payments.p2wpkh({ pubkey: publicKey, network })
                        .address
                );
            } else if (param.addressType === 'segwit_taproot') {
                return Promise.resolve(
                    bitcoin.payments.p2tr({
                        internalPubkey: publicKey.slice(1),
                        network,
                    }).address
                );
            }
        } catch (e) {}
        return Promise.reject(NewAddressError);
    }

    /**
     * Builds an unsigned Bitcoin transaction for MPC signing, returning the serialized raw transaction and per-input sighashes.
     *
     * @param param - MPC raw transaction parameters
     * @param param.data - UTXO transaction data including inputs, outputs, address (change), and feePerB
     * @returns Object with shape `{ raw: string, hash: string[] }` where raw is the unsigned tx hex
     *   and hash is an array of per-input sighash hex strings to be signed externally
     */
    getMPCRawTransaction(param: MpcRawTransactionParam): Promise<any> {
        try {
            const utxoTx = convert2UtxoTx(param.data);
            const hash: string[] = [];
            const unsignedTx = bitcoin.signBtc(
                utxoTx,
                '',
                this.network(),
                hash
            );
            const data: MpcRawTransactionData = {
                raw: unsignedTx,
                hash: hash,
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(GetMpcRawTransactionError);
        }
    }

    /**
     * Assembles a signed Bitcoin transaction from an unsigned raw tx and externally computed MPC signatures.
     *
     * @param param - MPC transaction assembly parameters
     * @param param.raw - Unsigned transaction hex string produced by getMPCRawTransaction
     * @param param.sigs - Array of DER-encoded signature hex strings (one per input), in the same order as the inputs
     * @returns Signed transaction hex string ready for broadcast
     */
    getMPCTransaction(param: MpcTransactionParam): Promise<any> {
        try {
            const hex = bitcoin.getMPCTransaction(
                param.raw,
                param.sigs as string[],
                false
            );
            return Promise.resolve(hex);
        } catch (e) {
            return Promise.reject(GetMpcTransactionError);
        }
    }

    /**
     * Computes the message hash for MPC signing of a Bitcoin message.
     *
     * @param param - Parameters forwarded to signMessage0; must include data.type and data.message
     * @returns Object with shape `{ hash: string }` where hash is the base64-encoded message signature hash
     */
    async getMPCRawMessage(param: MpcRawTransactionParam): Promise<any> {
        try {
            const msgHash = await this.signMessage0(param as SignTxParams);
            return Promise.resolve({ hash: msgHash });
        } catch (e) {
            return Promise.reject(GetMpcRawTransactionError);
        }
    }

    /**
     * Assembles a signed Bitcoin message from a pre-computed hash, MPC signature, and public key.
     *
     * @param param - MPC message signing parameters
     * @param param.hash - Message hash hex string produced by getMPCRawMessage
     * @param param.sigs - DER-encoded signature hex string from the MPC signer
     * @param param.publicKey - Hex-encoded compressed secp256k1 public key of the signer
     * @returns Base64-encoded compact Bitcoin message signature string
     */
    async getMPCSignedMessage(param: MpcMessageParam): Promise<any> {
        try {
            return Promise.resolve(
                bitcoin.message.getMPCSignedMessage(
                    param.hash,
                    param.sigs as string,
                    param.publicKey!
                )
            );
        } catch (e) {
            return Promise.reject(GetMpcTransactionError);
        }
    }

    /**
     * Builds an unsigned raw transaction or PSBT suitable for hardware wallet signing (no private key required).
     *
     * @param param - Signing parameters (same shape as signTransaction)
     * @param param.data.type - Transaction type; 2 produces a PSBT hex string, all others produce an unsigned tx hex string
     * @param param.data - UTXO transaction data including inputs, outputs, address (change), feePerB, and optional dustSize
     * @returns Unsigned transaction hex string for type != 2; PSBT hex string for type == 2
     */
    getHardWareRawTransaction(param: SignTxParams): Promise<any> {
        try {
            const type = param.data.type || 0;
            const utxoTx = convert2UtxoTx(param.data);
            if (type === 2) {
                // psbt
                const change = bitcoin.signBtc(
                    utxoTx,
                    '',
                    this.network(),
                    undefined,
                    true,
                    true
                );
                const dustSize = utxoTx.dustSize || 546;
                if (parseInt(change) >= dustSize) {
                    const changeUtxo = {
                        address: utxoTx.address,
                        amount: parseInt(change),
                        bip32Derivation: utxoTx.bip32Derivation,
                    } as bitcoin.utxoOutput;
                    utxoTx.outputs.push(changeUtxo as never);
                }
                const hex = bitcoin.buildPsbt(utxoTx, this.network());
                return Promise.resolve(hex);
            } else {
                // no need private key for hardware wallet
                const hex = bitcoin.signBtc(
                    utxoTx,
                    '',
                    this.network(),
                    undefined,
                    true
                );
                return Promise.resolve(hex);
            }
        } catch (e) {
            return Promise.reject(GetHardwareRawTransactionError);
        }
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            return Promise.resolve(
                bitcoin.Transaction.fromHex(param.data as string).getId()
            );
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }

    /**
     * Signs a UTF-8 message using the Bitcoin message signing protocol and returns a base64-encoded signature.
     *
     * @param param - Signing parameters
     * @param param.privateKey - WIF-encoded secp256k1 private key for the signing address
     *   (e.g. "KwTqEP5swztao5UdMWpxaAGtvmvQFjYGe1UDyrsZxjkLX9KVpN36")
     * @param param.data - Message data (TypedMessage shape)
     * @param param.data.type - Signing mode: 0 = ECDSA (Bitcoin signed message, default);
     *   1 = BIP-0322 simple (virtual-tx based)
     * @param param.data.message - UTF-8 string message to sign
     * @param param.data.address - Signing address (required for BIP-0322, type=1)
     * @returns Base64-encoded compact signature string
     */
    async signMessage(param: SignTxParams): Promise<string> {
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
        return this.signMessage0(param);
    }

    signMessage0(param: SignTxParams): Promise<string> {
        try {
            const typedMessage = param.data as TypedMessage;
            let signature;
            if (typedMessage.type === BITCOIN_MESSAGE_ECDSA) {
                signature = bitcoin.message.sign(
                    param.privateKey,
                    typedMessage.message,
                    this.network()
                );
            } else {
                signature = bitcoin.bip0322.signSimple(
                    typedMessage.message,
                    typedMessage.address!,
                    param.privateKey,
                    this.network()
                );
            }
            return Promise.resolve(signature);
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    /**
     * Signs arbitrary data using secp256k1, after converting the WIF private key to raw hex internally.
     * The message is JSON-serialized before signing, so pass a plain object or string as the message value.
     *
     * @param params - Signing parameters (SignCommonMsgParams)
     * @param params.privateKey - WIF-encoded secp256k1 private key
     *   (e.g. "KwTqEP5swztao5UdMWpxaAGtvmvQFjYGe1UDyrsZxjkLX9KVpN36")
     * @param params.message - Arbitrary message payload (plain object or string). Will be JSON-serialized.
     * @param params.addressType - Optional address type used to derive the corresponding public key
     *   ('Legacy', 'segwit_native', 'segwit_nested', 'segwit_taproot'). Defaults to 'Legacy'.
     * @param params.signType - Optional signature algorithm override (defaults to Secp256k1)
     * @returns Hex-encoded secp256k1 signature string
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        let addr = await this.getNewAddress({
            privateKey: params.privateKey,
            addressType: params.addressType,
        });
        let publicKey = addr.compressedPublicKey
            ? addr.compressedPublicKey
            : addr.publicKey;
        if (publicKey.startsWith('0x')) {
            publicKey = publicKey.substring(2);
        }
        let privateKey = privateKeyFromWIF(params.privateKey, this.network());
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: privateKey,
            publicKey: publicKey,
            addressType: params.addressType,
            message: params.message,
            signType: SignType.Secp256k1,
        });
    }

    async verifyMessage(param: VerifyMessageParams): Promise<boolean> {
        try {
            const typedMessage = param.data as TypedMessage;
            if (typedMessage.type === BITCOIN_MESSAGE_ECDSA) {
                const ret = bitcoin.message.verify(
                    typedMessage.publicKey!,
                    typedMessage.message,
                    param.signature
                );
                return Promise.resolve(ret);
            } else {
                const ret = bitcoin.bip0322.verifySimple(
                    typedMessage.message,
                    typedMessage.address!,
                    param.signature,
                    typedMessage.publicKey!,
                    this.network()
                );
                return Promise.resolve(ret);
            }
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    static async extractPsbtTransaction(txHex: string): Promise<string> {
        try {
            return Promise.resolve(bitcoin.extractPsbtTransaction(txHex));
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    /**
     * Validates a signed Bitcoin transaction against expected input/output data and returns a normalized summary.
     *
     * @param param - Validation parameters
     * @param param.tx - Signed transaction hex string to validate
     * @param param.data - Optional array of expected UTXO inputs; each entry's `amount` field is mapped to `value` before validation
     * @returns JSON string of the normalized transaction summary produced by ValidSignedTransaction
     */
    async validSignedTransaction(
        param: ValidSignedTransactionParams
    ): Promise<any> {
        try {
            if (param.data) {
                param.data.forEach((o: any) => (o.value = o.amount));
            }

            const tx = bitcoin.ValidSignedTransaction(
                param.tx,
                param.data,
                this.network()
            );
            return Promise.resolve(jsonStringifyUniform(tx));
        } catch (e) {
            return Promise.reject(validSignedTransactionError);
        }
    }

    async estimateFee(param: SignTxParams): Promise<number> {
        try {
            const type = param.data.type || 0;
            if (type === bitcoin.BtcXrcTypes.INSCRIBE) {
                // inscribe
                return Promise.reject(EstimateFeeError);
            } else if (type === bitcoin.BtcXrcTypes.PSBT) {
                // psbt
                return Promise.reject(EstimateFeeError);
            } else if (type === bitcoin.BtcXrcTypes.RUNE) {
                // rune
                try {
                    let wallet = new RuneWallet();
                    if (this.network() === networks.testnet) {
                        wallet = new RuneTestWallet();
                    }
                    return Promise.resolve(wallet.estimateFee(param));
                } catch (e) {
                    return Promise.reject(EstimateFeeError);
                }
            } else if (type === bitcoin.BtcXrcTypes.RUNEMAIN) {
                // rune
                try {
                    let wallet = new RuneMainWallet();
                    if (this.network() === networks.testnet) {
                        wallet = new RuneMainTestWallet();
                    }
                    return Promise.resolve(wallet.estimateFee(param));
                } catch (e) {
                    return Promise.reject(EstimateFeeError);
                }
            } else if (type === bitcoin.BtcXrcTypes.ARC20) {
                // arc20
                try {
                    let wallet = new AtomicalWallet();
                    if (this.network() === networks.testnet) {
                        wallet = new AtomicalTestWallet();
                    }
                    return Promise.resolve(wallet.estimateFee(param));
                } catch (e) {
                    return Promise.reject(EstimateFeeError);
                }
            } else {
                const utxoTx = convert2UtxoTx(param.data);
                const fee = bitcoin.estimateBtcFee(utxoTx, this.network());
                return Promise.resolve(fee);
            }
        } catch (e) {
            return Promise.reject(EstimateFeeError);
        }
    }

    /**
     * Builds a Bitcoin transaction in OneKey hardware wallet format from a UTXO transaction descriptor.
     *
     * @param txData - UTXO transaction descriptor (bitcoin.utxoTx) including inputs, outputs, address, and fee data
     * @returns OneKey-compatible transaction object produced by bitcoin.oneKeyBuildBtcTx
     */
    static async oneKeyBuildBtcTx(txData: bitcoin.utxoTx): Promise<any> {
        try {
            return Promise.resolve(bitcoin.oneKeyBuildBtcTx(txData));
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Builds a PSBT from the given signing parameters, delegating to RuneMainWallet for RUNEMAIN type.
     *
     * @param param - Signing parameters
     * @param param.data.type - Transaction type; only bitcoin.BtcXrcTypes.RUNEMAIN is currently handled
     * @param param - Full SignTxParams passed through to RuneMainWallet.buildPsbt for RUNEMAIN type
     * @returns PSBT hex string for RUNEMAIN type; null for all other types
     */
    async buildPsbt(param: SignTxParams): Promise<any> {
        const type = param.data.type || 0;
        if (type === bitcoin.BtcXrcTypes.RUNEMAIN) {
            // rune
            try {
                let wallet = new RuneMainWallet();
                if (this.network() === networks.testnet) {
                    wallet = new RuneMainTestWallet();
                }
                return Promise.resolve(wallet.buildPsbt(param));
            } catch (e) {
                return Promise.reject(SignTxError);
            }
        } else {
            let txHex = null;
            return Promise.resolve(txHex);
        }
    }

    async deriveContextHash(param: DeriveContextHashParams): Promise<string> {
        try {
            const network = this.network();
            if (param.mnemonic) {
                return await deriveContextHashFromMnemonic(param.mnemonic, param.appName, network, param.context, param.publicKey, param.canonicalNetworkOverride);
            } else if (param.privateKey) {
                return Promise.resolve(deriveContextHashFromPrivateKey(param.privateKey, param.appName, network, param.context, param.publicKey, param.canonicalNetworkOverride));
            } else {
                return Promise.reject(SignMsgError);
            }
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }
}

export class TBtcWallet extends BtcWallet {
    network() {
        return bitcoin.networks.testnet;
    }
}

export function number2Hex(n: number, length: number): string {
    let s = n.toString(16);
    const d = length - s.length;
    if (d > 0) {
        for (let i = 0; i < d; i++) {
            s = '0' + s;
        }
    }
    return s;
}

export function convert2UtxoTx(utxoTx: any): bitcoin.utxoTx {
    const tx = cloneObject(utxoTx);
    tx.inputs.forEach((it: any) => {
        it.amount = convert2Number(it.amount);
    });

    tx.outputs.forEach((it: any) => {
        it.amount = convert2Number(it.amount);
    });

    if (tx.omni) {
        tx.omni.amount = convert2Number(tx.omni.amount);
    }

    if (utxoTx.dustSize) {
        tx.dustSize = convert2Number(utxoTx.dustSize);
    }
    return tx;
}
