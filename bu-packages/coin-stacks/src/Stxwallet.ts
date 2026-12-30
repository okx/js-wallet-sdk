import { bip32, bip39 } from '@okxweb3/crypto-lib';
import {
    DerivePriKeyParams,
    GetDerivedPathParam,
    GetRawTransactionParams,
    NewAddressData,
    NewAddressParams,
    SignTxParams,
    TypedMessage,
    ValidAddressData,
    ValidAddressParams,
    VerifyMessageParams,
    BaseWallet,
    secp256k1SignTest,
    base,
    GenPrivateKeyError,
    GetPayLoadError,
    NewAddressError,
    SignMsgError,
    SignTxError,
    ValidPrivateKeyParams,
    ValidPrivateKeyData,
    SignCommonMsgParams,
    buildCommonSignMsg,
    SignType,
    InvalidPrivateKeyError,
    ValidAddressError,
} from '@okxweb3/coin-base';
import {
    createStacksPrivateKey,
    getPublicKey,
    getAddressFromPublicKey,
    validateStacksAddress,
    TransactionVersion,
    transfer,
    tokenTransfer,
    allowContractCaller,
    delegateStx,
    revokeDelegateStx,
    getTransferPayload,
    getTokenTransferPayload,
    getAllowContractCallerPayload,
    getDelegateStxPayload,
    getRevokeDelegateStxPayload,
    signMessageHashRsv,
    verifyMessageSignatureRsv,
    GenerateUnsignedContractCallTxArgs,
    makeContractCallTx,
    getContractCallPayload,
    hashMessage,
    publicKeyToString,
    bytesToHex,
    ClarityValue,
    signStructuredData,
    GenerateUnsignedContractDeployTxArgs,
    ContractDeployTx,
    getDeployPayload,
} from './index';

export type StxTransactionType =
    | 'transfer'
    | 'stack'
    | 'tokenTransfer'
    | 'allowContractCaller'
    | 'delegateStx'
    | 'revokeDelegateStx'
    | 'contractCall'
    | 'deployContract';

export type StxSignData = {
    type: StxTransactionType;
    data:
        | TokenTransfer
        | StxTransfer
        | AllowContractCaller
        | DelegateStx
        | RevokeDelegateStx
        | GenerateUnsignedContractCallTxArgs
        | contractCallPayload
        | GenerateUnsignedContractDeployTxArgs
        | deployPayload;
};

export interface DelegateStx {
    contract: string;
    contractName: string;
    functionName: string;
    delegateTo: string;
    untilBurnBlockHeight: number;
    amountMicroStx: number;
    poxAddress: string;
    cycles: number;
    burnBlockHeight: number;
    fee: number;
    nonce: number;
}

export interface RevokeDelegateStx {
    contract: string;
    contractName: string;
    functionName: string;
    fee: number;
    nonce: number;
}

export interface contractCallPayload {
    contract: string;
    contractName: string;
    functionName: string;
    functionArgs: string[];
}

export interface deployPayload {
    contractName: string;
    codeBody: string;
}

export interface StxTransfer {
    to: string;
    amount: number;
    memo: string;
    nonce: number;
    fee: number;
    anchorMode?: number;
}

export interface TokenTransfer {
    from: string;
    to: string;
    memo: string;
    amount: number;
    contract: string;
    contractName: string;
    tokenName: string;
    functionName: string;
    nonce: number;
    fee: number;
}

export interface AllowContractCaller {
    contract: string;
    contractName: string;
    functionName: string;
    caller: string;
    untilBurnBlockHeight: number;
    nonce: number;
    fee: number;
}

export type signTransactionResult = {
    txId: string;
    txSerializedHexString: string;
};

export class StxWallet extends BaseWallet {
    /**
     * Returns the BIP44 HD derivation path for Stacks at the given account index.
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/5757'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/5757'/0'/0/${param.index}`;
    }

    /**
     * Derives a compressed secp256k1 private key from a BIP39 mnemonic and HD path.
     *
     * @param param - Key derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase used as the seed source; required
     * @param param.hdPath - BIP44 HD path string (e.g. "m/44'/5757'/0'/0/0"); required
     * @returns Hex-encoded 33-byte compressed private key with `'01'` suffix appended (66 hex chars total)
     */
    getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        return bip39
            .mnemonicToSeedV2(param.mnemonic)
            .then((masterSeed) => {
                let childKey = bip32.fromSeedV2(masterSeed, param.hdPath);
                if (!childKey.privateKey) {
                    return Promise.reject(GenPrivateKeyError);
                }
                return Promise.resolve(base.toHex(childKey.privateKey) + '01');
            })
            .catch((e) => {
                return Promise.reject(GenPrivateKeyError);
            });
    }

    /**
     * Generates a random valid secp256k1 private key suitable for use with Stacks.
     *
     * @returns Hex-encoded 33-byte compressed private key with `'01'` suffix appended (66 hex chars total)
     */
    getRandomPrivateKey(): Promise<any> {
        try {
            while (true) {
                const privateKey = base.randomBytes(32);
                if (secp256k1SignTest(privateKey)) {
                    return Promise.resolve(base.toHex(privateKey, true) + '01');
                }
            }
        } catch (e) {}
        return Promise.reject(GenPrivateKeyError);
    }

    /**
     * Derives a Stacks address and compressed public key from a secp256k1 private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - Hex-encoded private key with optional `'01'` compressed suffix or `0x` prefix; required
     * @param param.version - Optional network version; pass `'Testnet'` to generate a testnet address, otherwise mainnet is used
     * @returns `{ address: string, publicKey: string }` — the Stacks address (SP… mainnet or ST… testnet) and the 33-byte compressed public key as hex
     */
    getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            let key = param.privateKey.toLowerCase().startsWith('0x')
                ? param.privateKey.substring(2)
                : param.privateKey;
            const privateKey = createStacksPrivateKey(key.toLowerCase());
            const publicKey = base.toHex(getPublicKey(privateKey).data);
            let address;
            if (param.version && param.version === 'Testnet') {
                address = getAddressFromPublicKey(
                    publicKey,
                    TransactionVersion.Testnet
                );
            } else {
                address = getAddressFromPublicKey(publicKey);
            }
            const data: NewAddressData = {
                address: address,
                publicKey: publicKey,
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    checkPrivateKey(privateKeyHex: string) {
        if (privateKeyHex.toLowerCase().startsWith('0x')) {
            privateKeyHex = privateKeyHex.substring(2);
        }
        createStacksPrivateKey(privateKeyHex);
        return true;
    }

    /**
     * Validates that a private key is a well-formed secp256k1 key accepted by Stacks.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key to validate; `0x` prefix and `'01'` suffix are both accepted
     * @returns `{ isValid: boolean, privateKey: string }` — validation result and the original private key string
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid;
        try {
            isValid = this.checkPrivateKey(param.privateKey);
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
     * Signs a Stacks transaction of any supported type and returns the transaction ID and
     * serialized hex string.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key, optionally with `'01'` compressed
     *   suffix (66-char) or without it (64-char); `0x` prefix is accepted and stripped automatically
     * @param param.data - Transaction descriptor with `type` and `data` fields
     * @param param.data.type - One of `'transfer'` | `'tokenTransfer'` | `'allowContractCaller'` |
     *   `'delegateStx'` | `'revokeDelegateStx'` | `'contractCall'` | `'deployContract'`
     * @param param.data.data - Type-specific payload object; for `'transfer'` this is `StxTransfer`
     *   with fields `to` (SP… mainnet address), `amount` (microSTX), `memo`, `nonce`, `fee`
     *   (microSTX), and optional `anchorMode` (1=on-chain, 2=off-chain, 3=any)
     * @returns `{ txId: string, txSerializedHexString: string }` — the transaction hash and the
     *   fully-signed serialized transaction as a lowercase hex string
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            if (param.privateKey.startsWith('0x')) {
                param.privateKey = param.privateKey.substring(2);
            }
            const data: StxSignData = param.data;
            if (data.type == 'transfer') {
                const transferParam = data.data as StxTransfer;
                const toValidation = await this.validAddress({
                    address: transferParam.to,
                });
                if (!toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (
                    transferParam.amount == null ||
                    transferParam.nonce == null ||
                    transferParam.fee == null
                ) {
                    return Promise.reject(SignTxError);
                }

                const tx: signTransactionResult = transfer(
                    param.privateKey,
                    transferParam.to,
                    transferParam.amount,
                    transferParam.memo,
                    transferParam.nonce,
                    transferParam.fee,
                    transferParam.anchorMode
                );
                return Promise.resolve(tx);
            } else if (data.type == 'tokenTransfer') {
                const contractCallParam = data.data as TokenTransfer;
                const toValidation = await this.validAddress({
                    address: contractCallParam.to,
                });
                if (!toValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                if (
                    contractCallParam.from == null ||
                    contractCallParam.amount == null ||
                    contractCallParam.contract == null ||
                    contractCallParam.contractName == null ||
                    contractCallParam.functionName == null
                ) {
                    return Promise.reject(SignTxError);
                }

                const tx: signTransactionResult = await tokenTransfer(
                    param.privateKey,
                    contractCallParam.from,
                    contractCallParam.to,
                    contractCallParam.memo,
                    contractCallParam.amount,
                    contractCallParam.contract,
                    contractCallParam.contractName,
                    contractCallParam.tokenName,
                    contractCallParam.functionName,
                    contractCallParam.nonce,
                    contractCallParam.fee
                );
                return Promise.resolve(tx);
            } else if (data.type == 'allowContractCaller') {
                const contractCallParam = data.data as AllowContractCaller;
                if (
                    contractCallParam.caller == null ||
                    contractCallParam.contract == null ||
                    contractCallParam.contractName == null ||
                    contractCallParam.functionName == null
                ) {
                    return Promise.reject(SignTxError);
                }

                const tx: signTransactionResult = await allowContractCaller(
                    param.privateKey,
                    contractCallParam.caller,
                    contractCallParam.contract,
                    contractCallParam.contractName,
                    contractCallParam.functionName,
                    contractCallParam.untilBurnBlockHeight,
                    contractCallParam.nonce,
                    contractCallParam.fee
                );
                return Promise.resolve(tx);
            } else if (data.type == 'delegateStx') {
                const delegateStxParam = data.data as DelegateStx;
                if (
                    delegateStxParam.contract == null ||
                    delegateStxParam.contractName == null ||
                    delegateStxParam.functionName == null ||
                    delegateStxParam.amountMicroStx == null ||
                    delegateStxParam.delegateTo == null
                ) {
                    return Promise.reject(SignTxError);
                }
                const tx: signTransactionResult = await delegateStx(
                    param.privateKey,
                    delegateStxParam.contract,
                    delegateStxParam.contractName,
                    delegateStxParam.functionName,
                    delegateStxParam.delegateTo,
                    delegateStxParam.poxAddress,
                    delegateStxParam.amountMicroStx,
                    delegateStxParam.untilBurnBlockHeight,
                    delegateStxParam.nonce,
                    delegateStxParam.fee
                );
                return Promise.resolve(tx);
            } else if (data.type == 'revokeDelegateStx') {
                const revokeDelegateStxParam = data.data as RevokeDelegateStx;
                if (
                    revokeDelegateStxParam.contract == null ||
                    revokeDelegateStxParam.contractName == null ||
                    revokeDelegateStxParam.functionName == null
                ) {
                    return Promise.reject(SignTxError);
                }
                const tx: signTransactionResult = await revokeDelegateStx(
                    param.privateKey,
                    revokeDelegateStxParam.contract,
                    revokeDelegateStxParam.contractName,
                    revokeDelegateStxParam.functionName,
                    revokeDelegateStxParam.nonce,
                    revokeDelegateStxParam.fee
                );
                return Promise.resolve(tx);
            } else if (data.type == 'contractCall') {
                const contractCallParam =
                    data.data as GenerateUnsignedContractCallTxArgs;
                const tx = await makeContractCallTx(
                    contractCallParam,
                    param.privateKey
                );
                return Promise.resolve(tx);
            } else if (data.type == 'deployContract') {
                const contractCallParam =
                    data.data as GenerateUnsignedContractDeployTxArgs;
                const tx = await ContractDeployTx(
                    contractCallParam,
                    param.privateKey
                );
                return Promise.resolve(tx);
            }
            return Promise.reject(SignTxError);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Signs an arbitrary message (e.g. a JSON wallet-ID object) with the secp256k1 private key
     * using the common cross-chain signing format defined in `@okxweb3/coin-base`.
     *
     * @param params - Signing parameters (`SignCommonMsgParams`)
     * @param params.privateKey - Hex-encoded secp256k1 private key with optional `'01'` compressed
     *   suffix (66-char) or without it (64-char); `0x` prefix is accepted and stripped. The `'01'`
     *   suffix is removed before the raw 32-byte key material is passed to the secp256k1 signer.
     * @param params.message - The message to sign; may be a string or any JSON-serializable value
     * @param params.version - Optional signing-format version (forwarded to base implementation)
     * @returns A promise that resolves to the signed message string in the base common-msg format
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        let key = params.privateKey.toLowerCase().startsWith('0x')
            ? params.privateKey.substring(2)
            : params.privateKey;
        const privateKey = createStacksPrivateKey(key.toLowerCase());
        const priKey = privateKey.compressed
            ? base.toHex(privateKey.data.slice(0, 32))
            : base.toHex(privateKey.data);
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: priKey,
            message: params.message,
            signType: SignType.Secp256k1,
            version: params.version,
        });
    }

    /**
     * Signs a plain message or SIP-018 structured-data message and returns the RSV signature and
     * the signer's compressed public key.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded secp256k1 private key with optional `'01'` compressed
     *   suffix or `0x` prefix (both stripped automatically); must be a valid 32-byte key
     * @param param.data - Message descriptor with a `type` discriminant field
     * @param param.data.type - Either `'signMessage'` (plain text, hashed with SHA-512/256 + Stacks
     *   prefix via `hashMessage`) or `'signStructuredData'` (SIP-018 Clarity domain + message)
     * @param param.data.message - For `'signMessage'`: the plain string to sign.
     *   For `'signStructuredData'`: a `ClarityValue` representing the message payload
     * @param param.data.domain - For `'signStructuredData'` only: a `ClarityValue` tuple describing
     *   the contract domain (name, version, chain-id) per SIP-018
     * @returns `{ signature: string, publicKey: string }` — the 65-byte RSV signature as a hex
     *   string and the compressed secp256k1 public key as a 33-byte hex string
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
            let privateKeyHex = param.privateKey;
            if (privateKeyHex.startsWith('0x')) {
                privateKeyHex = privateKeyHex.substring(2);
            }
            const privateKey = createStacksPrivateKey(privateKeyHex);
            if (param.data.type == 'signMessage') {
                const messageHash = hashMessage(param.data.message);
                const signature = signMessageHashRsv({
                    messageHash: bytesToHex(messageHash),
                    privateKey: privateKey,
                });
                return Promise.resolve({
                    signature: signature.data,
                    publicKey: publicKeyToString(getPublicKey(privateKey)),
                });
            } else if (param.data.type == 'signStructuredData') {
                const message = param.data.message as ClarityValue;
                const domain = param.data.domain as ClarityValue;
                const signature = signStructuredData({
                    message,
                    domain,
                    privateKey,
                }).data;
                return Promise.resolve({
                    signature: signature,
                    publicKey: publicKeyToString(getPublicKey(privateKey)),
                });
            }
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    /**
     * Verifies a Stacks RSV message signature against a public key.
     *
     * @param param - Verification parameters
     * @param param.signature - The 65-byte RSV signature as a hex string to verify
     * @param param.data - Message descriptor containing the original message and signer public key
     * @param param.data.message - The original plain-text message that was signed
     * @param param.data.publicKey - The compressed secp256k1 public key (33-byte hex) of the expected signer; required
     * @returns `true` if the signature is valid for the given message and public key, `false` otherwise
     */
    async verifyMessage(param: VerifyMessageParams): Promise<any> {
        try {
            const d = param.data as TypedMessage;
            if (d.publicKey === undefined) {
                return Promise.reject(SignMsgError);
            }
            const signature = param.signature;
            const message = hashMessage(param.data.message);
            const publicKey = d.publicKey;
            return Promise.resolve(
                verifyMessageSignatureRsv({ signature, message, publicKey })
            );
        } catch (e) {
            return Promise.reject(e);
        }
    }

    /**
     * Validates that an address is a well-formed Stacks mainnet address.
     *
     * @param param - Validation parameters
     * @param param.address - The Stacks address string to validate; only mainnet addresses with `SP` or `SM` prefix are accepted
     * @returns `{ isValid: boolean, address: string }` — validation result and the original address string
     */
    validAddress(param: ValidAddressParams): Promise<any> {
        // Only accept mainnet addresses (SP and SM prefixes)
        const isMainnetAddress =
            param.address.startsWith('SP') || param.address.startsWith('SM');
        const isValid =
            validateStacksAddress(param.address) && isMainnetAddress;

        let data: ValidAddressData = {
            isValid,
            address: param.address,
        };
        return Promise.resolve(data);
    }

    getRawTransaction(param: GetRawTransactionParams): Promise<string> {
        try {
            const data: StxSignData = param.data;
            if (data.type == 'transfer') {
                const transferParam = data.data as StxTransfer;
                if (transferParam.to == null || transferParam.amount == null) {
                    return Promise.reject(GetPayLoadError);
                }
                const serializePayload = getTransferPayload(
                    transferParam.to,
                    transferParam.amount,
                    transferParam.memo
                );
                return Promise.resolve(serializePayload);
            } else if (data.type == 'tokenTransfer') {
                const contractCallParam = data.data as TokenTransfer;
                if (
                    contractCallParam.from == null ||
                    contractCallParam.to == null ||
                    contractCallParam.amount == null ||
                    contractCallParam.contract == null ||
                    contractCallParam.contractName == null ||
                    contractCallParam.functionName == null
                ) {
                    return Promise.reject(GetPayLoadError);
                }
                const serializePayload = getTokenTransferPayload(
                    contractCallParam.from,
                    contractCallParam.to,
                    contractCallParam.memo,
                    contractCallParam.amount,
                    contractCallParam.contract,
                    contractCallParam.contractName,
                    contractCallParam.functionName
                );
                return Promise.resolve(serializePayload);
            } else if (data.type == 'allowContractCaller') {
                const contractCallParam = data.data as AllowContractCaller;
                if (
                    contractCallParam.caller == null ||
                    contractCallParam.contract == null ||
                    contractCallParam.contractName == null ||
                    contractCallParam.functionName == null
                ) {
                    return Promise.reject(GetPayLoadError);
                }
                const serializePayload = getAllowContractCallerPayload(
                    contractCallParam.caller,
                    contractCallParam.contract,
                    contractCallParam.contractName,
                    contractCallParam.functionName,
                    contractCallParam.untilBurnBlockHeight
                );
                return Promise.resolve(serializePayload);
            } else if (data.type == 'delegateStx') {
                const delegateStxParam = data.data as DelegateStx;
                if (
                    delegateStxParam.contract == null ||
                    delegateStxParam.contractName == null ||
                    delegateStxParam.functionName == null ||
                    delegateStxParam.amountMicroStx == null ||
                    delegateStxParam.delegateTo == null
                ) {
                    return Promise.reject(GetPayLoadError);
                }
                const serializePayload = getDelegateStxPayload(
                    delegateStxParam.contract,
                    delegateStxParam.contractName,
                    delegateStxParam.functionName,
                    delegateStxParam.delegateTo,
                    delegateStxParam.poxAddress,
                    delegateStxParam.amountMicroStx,
                    delegateStxParam.untilBurnBlockHeight
                );
                return Promise.resolve(serializePayload);
            } else if (data.type == 'revokeDelegateStx') {
                const delegateStxParam = data.data as RevokeDelegateStx;
                if (
                    delegateStxParam.contract == null ||
                    delegateStxParam.contractName == null ||
                    delegateStxParam.functionName == null
                ) {
                    return Promise.reject(GetPayLoadError);
                }
                const serializePayload = getRevokeDelegateStxPayload(
                    delegateStxParam.contract,
                    delegateStxParam.contractName,
                    delegateStxParam.functionName
                );
                return Promise.resolve(serializePayload);
            } else if (data.type == 'contractCall') {
                const contractCallParam = data.data as contractCallPayload;
                const serializePayload = getContractCallPayload(
                    contractCallParam.contract,
                    contractCallParam.contractName,
                    contractCallParam.functionName,
                    contractCallParam.functionArgs
                );
                return Promise.resolve(serializePayload);
            } else if (data.type == 'deployContract') {
                const deployPayload = data.data as deployPayload;
                const serializePayload = getDeployPayload(
                    deployPayload.contractName,
                    deployPayload.codeBody
                );
                return Promise.resolve(serializePayload);
            }
            return Promise.reject(GetPayLoadError);
        } catch (e) {
            return Promise.reject(GetPayLoadError);
        }
    }
}
