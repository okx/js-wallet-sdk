import {
    BaseWallet,
    buildCommonSignMsg,
    CalcTxHashError,
    CalcTxHashParams,
    DerivePriKeyParams,
    GenPrivateKeyError,
    GetDerivedPathParam,
    NewAddressError,
    NewAddressParams,
    SignCommonMsgParams,
    SignMsgError,
    SignTxError,
    SignTxParams,
    SignType,
    ValidAddressData,
    ValidAddressError,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { signUtil } from '@okxweb3/crypto-lib';
import { base, BN } from '@okxweb3/coin-base';
import {
    AccessKey,
    addKey,
    checkPrivateKey,
    createTransaction,
    deleteKey,
    functionCall,
    getAddress,
    getPubkey,
    publicKeyFromBase58,
    publicKeyFromSeed,
    SCHEMA,
    SignedTransaction,
    signTransaction,
    transfer,
    validateAddress,
} from './index';
import { MessagePayload, SignMessageParamsNEP } from './nearlib';
import { functionCallAccessKey, fullAccessKey } from './transaction';
import { serialize } from 'borsh';

export enum NearTypes {
    TransferNear = 0,
    TransferToken = 1,
    DAppTx = 2,
    DAppTxs = 3,
    AddKey = 4,
    DelKey = 5,
}

export type ActionParams = {
    methodName: string;
    deposit?: string;
    args: any;
    gas?: string;
};

export type DAppTxParams = {
    from: string;
    blockHash: string;
    receiverId: string;
    nonce: number;
    actions: ActionParams[];
};

export type TransactionParams = {
    receiverId: string;
    actions: ActionParams[];
};

export type DAppTxsParams = {
    from: string;
    blockHash: string;
    nonce: number;
    transactions: TransactionParams[];
};

export type TransferParams = {
    from: string;
    blockHash: string;
    receiverId: string;
    nonce: number;
    amount: string;
};

export type TransferTokenParams = {
    from: string;
    blockHash: string;
    receiverId: string;
    contract: string;
    nonce: number;

    amount: string;

    depositGas: string;
    transferGas: string;
    depositValue: string;
    minTransferTokenValue: string;
    shouldDeposit: boolean;
};

export type TransferTokenArg = {
    amount: string;
    receiver_id: string;
};

export type AddKeyParams = {
    from: string;
    blockHash: string;
    nonce: number;
    receiverId: string;
    publicKey: string;
    accessKey: AccessKey;
};

export type AddKeyParamsSES = {
    from: string;
    blockHash: string;
    nonce: number;
    receiverId: string;
    publicKey: string;
    accessKeyUseFull: boolean; // Extension wallets always set this to false
    accessKeyReceiverId: string;
    accessKeyMethodNames: string[];
    accessKeyAllowance: string; // need convert to BN
};

export type DelKeyParams = {
    from: string;
    blockHash: string;
    nonce: number;
    receiverId: string;
    publicKey: string;
};

export class NearWallet extends BaseWallet {
    /**
     * Returns the BIP44 HD derivation path for NEAR (coin type 397).
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/397'/0'"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/397'/${param.index}'`;
    }

    /**
     * Generates a random Ed25519 private key encoded in NEAR's canonical Base58 format.
     *
     * @returns Private key string in `ed25519:<Base58(seed+pubkey)>` format (64-byte concatenation of seed and public key, Base58-encoded)
     */
    async getRandomPrivateKey(): Promise<any> {
        try {
            const privateKeyHex = signUtil.ed25519.ed25519_getRandomPrivateKey(
                false,
                'hex'
            );
            const publicKey = base.toHex(
                signUtil.ed25519.publicKeyCreate(base.fromHex(privateKeyHex)),
                false
            );
            return Promise.resolve(
                'ed25519:' +
                    base.toBase58(base.fromHex(privateKeyHex + publicKey))
            );
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives an Ed25519 private key from a mnemonic phrase and HD path, encoded in NEAR's canonical Base58 format.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase; required
     * @param param.hdPath - BIP44 derivation path (e.g. `"m/44'/397'/0'"`); required
     * @returns Private key string in `ed25519:<Base58(seed+pubkey)>` format
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        try {
            const privateKeyHex =
                await signUtil.ed25519.ed25519_getDerivedPrivateKey(
                    param.mnemonic,
                    param.hdPath,
                    false,
                    'hex'
                );
            const publicKey = base.toHex(
                signUtil.ed25519.publicKeyCreate(base.fromHex(privateKeyHex))
            );
            return Promise.resolve(
                'ed25519:' +
                    base.toBase58(base.fromHex(privateKeyHex + publicKey))
            );
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives a NEAR address and Ed25519 public key from a private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - Ed25519 private key in one of the accepted formats: `ed25519:<Base58(seed+pubkey)>`, a 32/64-byte hex string with `0x`/`0X` prefix, or a raw 32/64-byte hex string without prefix; required
     * @returns Object with shape `{address: string, publicKey: string}` where `address` is the 64-char lowercase hex implicit account ID and `publicKey` is the Base58-encoded Ed25519 public key
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            if (!param.privateKey) {
                throw NewAddressError;
            }
            if (
                param.privateKey.startsWith('0x') ||
                param.privateKey.startsWith('0X')
            ) {
                let pri = param.privateKey.substring(2);
                if (base.isHexString('0x' + pri)) {
                    return Promise.resolve({
                        address: getAddress(param.privateKey),
                        publicKey: getPubkey(param.privateKey),
                    });
                }
            }
            if (
                !param.privateKey.startsWith('0x') &&
                !param.privateKey.startsWith('0X') &&
                base.isHexString('0x' + param.privateKey)
            ) {
                return Promise.resolve({
                    address: getAddress(param.privateKey),
                    publicKey: getPubkey(param.privateKey),
                });
            }
            const parts = param.privateKey.split(':');
            if (parts.length != 2 || parts[0] != 'ed25519') {
                throw NewAddressError;
            }
            const pk = base.fromBase58(parts[1]);
            const seedHex = base.toHex(pk.slice(0, 32));
            const address = getAddress(seedHex);
            return Promise.resolve({
                address: address,
                publicKey: getPubkey(seedHex),
            });
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates a NEAR Ed25519 private key in hex or `ed25519:<Base58>` format.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Private key to validate; accepted formats: `ed25519:<Base58(seed+pubkey)>`, hex string with or without `0x` prefix; required
     * @returns Object with shape `{isValid: boolean, privateKey: string}` where `isValid` indicates whether the key is a valid Ed25519 seed
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        const key =
            param.privateKey.startsWith('0x') ||
            param.privateKey.startsWith('0X')
            ? param.privateKey
            : '0x' + param.privateKey;
        let isValid: boolean;
        if (base.isHexString(key)) {
            try {
                isValid = checkPrivateKey(param.privateKey);
            } catch (e) {
                isValid = false;
            }
        } else {
            const parts = param.privateKey.split(':');
            if (parts.length != 2 || parts[0] != 'ed25519') {
                isValid = false;
            } else {
                const pk = base.fromBase58(parts[1]);
                const seedHex = base.toHex(pk.slice(0, 32));
                try {
                    isValid = checkPrivateKey(seedHex);
                } catch (e) {
                    isValid = false;
                }
            }
        }
        const data: ValidPrivateKeyData = {
            isValid: isValid,
            privateKey: param.privateKey,
        };
        return Promise.resolve(data);
    }

    private getPrivateKeyBytes(privateKey: string): Uint8Array {
        const isHexPrefixed =
            privateKey.startsWith('0x') || privateKey.startsWith('0X');
        const hex = isHexPrefixed ? privateKey.substring(2) : privateKey;

        if (base.isHexString('0x' + hex)) {
            checkPrivateKey(privateKey);
            return base.fromHex(hex);
        }

        const parts = privateKey.split(':');
        if (parts.length != 2 || parts[0] != 'ed25519') {
            throw NewAddressError;
        }
        const privateKeyBytes = base.fromBase58(parts[1]);
        checkPrivateKey(base.toHex(privateKeyBytes));
        return privateKeyBytes;
    }

    getBase58Address(privateKey: string) {
        const privateKeyBytes = this.getPrivateKeyBytes(privateKey);
        const seedHex = base.toHex(privateKeyBytes.slice(0, 32));
        return getAddress(seedHex);
    }

    getPrvFromBase58(privateKey: string) {
        return base.toHex(this.getPrivateKeyBytes(privateKey));
    }

    getBase58Pubkey(privateKey: string) {
        const privateKeyBytes = this.getPrivateKeyBytes(privateKey);
        const seedHex = base.toHex(privateKeyBytes.slice(0, 32));
        return publicKeyFromSeed(seedHex);
    }

    /**
     * Signs an arbitrary message with an Ed25519 key for NEAR off-chain use cases (e.g. wallet authentication).
     *
     * @param params - Signing parameters
     * @param params.privateKey - Ed25519 private key in `ed25519:<Base58(seed+pubkey)>` format, or a 32/64-byte hex string (with or without `0x` prefix)
     * @param params.message - The message to sign; can be a string or JSON-serializable object
     * @returns Hex-encoded Ed25519 signature (128 hex chars, 64 bytes)
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        let privateKey =
            params.privateKey.startsWith('0x') ||
            params.privateKey.startsWith('0X')
                ? params.privateKey.substring(2)
                : params.privateKey;
        if (
            !params.privateKey.startsWith('0x') &&
            !params.privateKey.startsWith('0X') &&
            !base.isHexString('0x' + params.privateKey)
        ) {
            const parts = params.privateKey.split(':');
            if (parts.length != 2 || parts[0] != 'ed25519') {
                throw Error('invalid privateKey');
            }
            const pk = base.fromBase58(parts[1]);
            privateKey = base.toHex(pk.slice(0, 32));
        }
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: privateKey,
            message: params.message,
            signType: SignType.ED25519,
        });
    }

    /**
     * Signs a NEP-413 off-chain message payload for NEAR wallet authentication flows.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Ed25519 private key in `ed25519:<Base58(seed+pubkey)>` format, or a 32/64-byte hex string (with or without `0x` prefix)
     * @param param.data - NEP-413 message parameters
     * @param param.data.message - Human-readable message string to sign (e.g. `'log me in'`)
     * @param param.data.recipient - The dApp origin or URL that requested the signature (e.g. `'http://localhost:3000'`)
     * @param param.data.nonce - Exactly 32-byte `Buffer` used to prevent replay attacks
     * @param param.data.callbackUrl - Optional URL the wallet should redirect to after signing
     * @param param.data.state - Optional opaque string passed through to the callback
     * @returns Base64-encoded Ed25519 signature (88 chars) of the SHA-256 hash of the Borsh-encoded `MessagePayload`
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
        try {
            const data = param.data as SignMessageParamsNEP;
            const { message, nonce, recipient, callbackUrl } = data;
            const nonceArray = Buffer.from(nonce);
            if (nonceArray.length !== 32) {
                throw Error('Expected nonce to be a 32 bytes buffer');
            }
            const payload = new MessagePayload({
                message,
                nonce: nonceArray,
                recipient,
                callbackUrl,
            });
            const encodedPayload = serialize(SCHEMA, payload);
            const hash = base.sha256(encodedPayload);
            const prvHex = this.getPrvFromBase58(param.privateKey);
            const privateKey = base.fromHex(prvHex);
            const s = signUtil.ed25519.sign(hash, privateKey);
            return Promise.resolve(Buffer.from(s).toString('base64'));
        } catch (e) {
            return Promise.reject(SignMsgError);
        }
    }

    /**
     * Signs a NEAR on-chain transaction and returns a Base64-encoded Borsh-serialized `SignedTransaction` ready for broadcast.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Ed25519 private key in `ed25519:<Base58(seed+pubkey)>` format or as a 32/64-byte hex string with an optional `0x`/`0X` prefix
     * @param param.data - Transaction-type-specific data object; the `type` field (a `NearTypes` enum value) selects the transaction shape:
     * @param param.data.type - `NearTypes.TransferNear` (0), `TransferToken` (1), `DAppTx` (2), `DAppTxs` (3), `AddKey` (4), or `DelKey` (5)
     * @param param.data.blockHash - Recent block hash, Base58-encoded (must be within ~24 h of the current block); decoded to 32 bytes internally
     * @param param.data.nonce - Per-access-key nonce for `(signer_id, public_key)` — NOT a per-account nonce
     * @param param.data.from - Signer account ID; if empty or omitted, the address derived from `privateKey` is used
     * @param param.data.receiverId - Recipient account ID (named or 64-char implicit hex); for `TransferToken`, this is the token recipient, while the NEAR tx `receiver_id` is the FT contract
     * @param param.data.amount - Transfer amount as a yoctoNEAR decimal string (e.g. `'1000000000000000000000000'` = 1 NEAR); used for `TransferNear`
     * @param param.data.contract - FT contract account ID (used for `TransferToken` only)
     * @param param.data.depositGas - Gas for `storage_deposit` call as a yoctoNEAR string (used for `TransferToken` with `shouldDeposit: true`)
     * @param param.data.transferGas - Gas for `ft_transfer` call as a yoctoNEAR string (used for `TransferToken`)
     * @param param.data.depositValue - NEAR deposit for `storage_deposit` as a yoctoNEAR string (used for `TransferToken` with `shouldDeposit: true`)
     * @param param.data.minTransferTokenValue - Minimum NEAR deposit for `ft_transfer` as a yoctoNEAR string (used for `TransferToken`)
     * @param param.data.shouldDeposit - If `true`, prepends a `storage_deposit` action before `ft_transfer` (used for `TransferToken`)
     * @param param.data.actions - Array of `ActionParams` `{methodName, args, gas?, deposit?}` for `DAppTx` (single receiver) or per-transaction for `DAppTxs`
     * @param param.data.transactions - Array of `{receiverId, actions[]}` for `DAppTxs` batch; each tx's nonce is `data.nonce + index`
     * @param param.data.publicKey - Base58 public key to add or delete (used for `AddKey` and `DelKey`)
     * @param param.data.accessKeyUseFull - `true` for FullAccess key, `false` for FunctionCall key (used for `AddKey`)
     * @param param.data.accessKeyReceiverId - Contract account the FunctionCall key is restricted to (required when `accessKeyUseFull: false`)
     * @param param.data.accessKeyMethodNames - Allowed method names for the FunctionCall key (required when `accessKeyUseFull: false`)
     * @param param.data.accessKeyAllowance - yoctoNEAR allowance for the FunctionCall key as a decimal string (required when `accessKeyUseFull: false`)
     * @returns Base64-encoded Borsh `SignedTransaction` string for single-tx types, or an array of such strings for `DAppTxs`
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            const type = param.data.type || 0;
            const privateKeyBytes = this.getPrivateKeyBytes(param.privateKey);
            const seedHex = base.toHex(privateKeyBytes.slice(0, 32));
            const addr = getAddress(seedHex);
            const publicKey = publicKeyFromSeed(seedHex);
            const prvHex = base.toHex(privateKeyBytes);
            if (type === NearTypes.TransferNear) {
                let data = param.data as TransferParams;

                // Validate recipient address
                const validation = await this.validAddress({
                    address: data.receiverId,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }

                const fromAddress = !data.from ? addr : data.from;
                const tx = createTransaction(
                    fromAddress,
                    publicKey,
                    data.receiverId,
                    data.nonce,
                    [],
                    base.fromBase58(data.blockHash)
                );
                tx.actions.push(transfer(new BN(data.amount)));
                const [_, signedTx] = await signTransaction(tx, prvHex);
                return Promise.resolve(base.toBase64(signedTx.encode()));
            } else if (type === NearTypes.AddKey) {
                let data = param.data as AddKeyParamsSES;
                if (!data.publicKey) {
                    return Promise.reject(SignTxError);
                }

                if (!data.accessKeyUseFull) {
                    if (
                        !data.accessKeyReceiverId ||
                        !data.accessKeyMethodNames ||
                        !data.accessKeyAllowance
                    ) {
                        return Promise.reject(SignTxError);
                    }
                }

                // Validate recipient address
                const validation = await this.validAddress({
                    address: data.receiverId,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }

                const fromAddress = !data.from ? addr : data.from;
                const tx = createTransaction(
                    fromAddress,
                    publicKey,
                    data.receiverId,
                    data.nonce,
                    [],
                    base.fromBase58(data.blockHash)
                );
                const accessKey = data.accessKeyUseFull
                    ? fullAccessKey()
                    : functionCallAccessKey(
                          data.accessKeyReceiverId,
                          data.accessKeyMethodNames,
                          new BN(data.accessKeyAllowance)
                      );
                tx.actions.push(
                    addKey(publicKeyFromBase58(data.publicKey), accessKey)
                );
                const [_, signedTx] = await signTransaction(tx, prvHex);
                return Promise.resolve(base.toBase64(signedTx.encode()));
            } else if (type === NearTypes.DelKey) {
                let data = param.data as DelKeyParams;
                if (!data.publicKey) {
                    return Promise.reject(SignTxError);
                }

                // Validate recipient address
                const validation = await this.validAddress({
                    address: data.receiverId,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }

                const fromAddress = !data.from ? addr : data.from;
                const tx = createTransaction(
                    fromAddress,
                    publicKey,
                    data.receiverId,
                    data.nonce,
                    [],
                    base.fromBase58(data.blockHash)
                );
                tx.actions.push(deleteKey(publicKeyFromBase58(data.publicKey)));
                const [_, signedTx] = await signTransaction(tx, prvHex);
                return Promise.resolve(base.toBase64(signedTx.encode()));
            } else if (type === NearTypes.TransferToken) {
                let data = param.data as TransferTokenParams;

                // Validate recipient and contract addresses
                const receiverValidation = await this.validAddress({
                    address: data.receiverId,
                });
                const contractValidation = await this.validAddress({
                    address: data.contract,
                });
                if (
                    !receiverValidation.isValid ||
                    !contractValidation.isValid
                ) {
                    return Promise.reject(ValidAddressError);
                }

                const fromAddress = !data.from ? addr : data.from;
                const tx = createTransaction(
                    fromAddress,
                    publicKey,
                    data.contract,
                    data.nonce,
                    [],
                    base.fromBase58(data.blockHash)
                );
                if (data.shouldDeposit) {
                    const args = { account_id: data.receiverId };
                    const action = functionCall(
                        'storage_deposit',
                        args,
                        new BN(data.depositGas),
                        new BN(data.depositValue)
                    );
                    tx.actions.push(action);
                }
                const args: TransferTokenArg = {
                    amount: data.amount,
                    receiver_id: data.receiverId,
                };
                const action = functionCall(
                    'ft_transfer',
                    args,
                    new BN(data.transferGas),
                    new BN(data.minTransferTokenValue)
                );
                tx.actions.push(action);
                const [_, signedTx] = await signTransaction(tx, prvHex);
                return Promise.resolve(base.toBase64(signedTx.encode()));
            } else if (type === NearTypes.DAppTx) {
                let data = param.data as DAppTxParams;
                if (!data.actions || data.actions.length == 0) {
                    return Promise.reject(SignTxError);
                }

                // Validate recipient address
                const validation = await this.validAddress({
                    address: data.receiverId,
                });
                if (!validation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                // @ts-ignore
                let actions = data.actions.map((item) =>
                    functionCall(
                        item.methodName,
                        item.args,
                        new BN(item.gas!),
                        new BN(item.deposit!)
                    )
                );
                const fromAddress = !data.from ? addr : data.from;
                const [_, signedTx] = await signTransaction(
                    data.receiverId,
                    data.nonce,
                    actions,
                    base.fromBase58(data.blockHash),
                    prvHex,
                    fromAddress
                );
                return Promise.resolve(base.toBase64(signedTx.encode()));
            } else if (type === NearTypes.DAppTxs) {
                let data = param.data as DAppTxsParams;
                if (!data.transactions || data.transactions.length == 0) {
                    return Promise.reject(SignTxError);
                }

                // Validate all recipient addresses in the transactions
                for (let tx of data.transactions) {
                    const validation = await this.validAddress({
                        address: tx.receiverId,
                    });
                    if (!validation.isValid) {
                        return Promise.reject(ValidAddressError);
                    }
                }

                const fromAddress = !data.from ? addr : data.from;
                let txs = [];
                for (let i = 0; i < data.transactions.length; i++) {
                    let tx = data.transactions[i];
                    // @ts-ignore
                    let actions = tx.actions.map((item) =>
                        functionCall(
                            item.methodName,
                            item.args,
                            new BN(item.gas!),
                            new BN(item.deposit!)
                        )
                    );
                    const [_, signedTx] = await signTransaction(
                        tx.receiverId,
                        new BN(data.nonce).add(new BN(i)).toNumber(),
                        actions,
                        base.fromBase58(data.blockHash),
                        prvHex,
                        fromAddress
                    );
                    txs.push(base.toBase64(signedTx.encode()));
                }
                return Promise.resolve(txs);
            } else {
                return Promise.reject(SignTxError);
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Validates a NEAR account address (named account or 64-char implicit hex account).
     *
     * @param param - Validation parameters
     * @param param.address - NEAR account ID to validate; required
     * @returns Object with shape `{isValid: boolean, address: string}` where `isValid` indicates whether the address conforms to NEAR account ID rules
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        let isValid = false;
        try {
            isValid = validateAddress(param.address);
        } catch (e) {}

        let data: ValidAddressData = {
            isValid: isValid,
            address: param.address,
        };
        return Promise.resolve(data);
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            let tx = SignedTransaction.decode(
                Buffer.from(base.fromBase64(param.data))
            );
            let hash = base.toBase58(base.sha256(tx.transaction.encode()));
            return Promise.resolve(hash);
        } catch (e) {
            throw CalcTxHashError;
        }
    }
}
