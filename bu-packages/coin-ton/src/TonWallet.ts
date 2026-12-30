import {
    BaseWallet,
    CalcTxHashError,
    CalcTxHashParams,
    DerivePriKeyParams,
    GenPrivateKeyError,
    GetDerivedPathParam,
    NewAddressData,
    NewAddressError,
    NewAddressParams,
    SignCommonMsgParams,
    SignTxError,
    SignTxParams,
    SignType,
    ValidAddressError,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
    base,
} from '@okxweb3/coin-base';
import {
    checkSeed,
    convertAddress,
    getAddressBySeed,
    getPubKeyBySeed,
    getVenomAddressBySeed,
    getWalletContract,
    parseAddress,
    validateAddress,
} from './api/address';
import {
    addExtension,
    calcExternalMessageNormalizedHash,
    jettonMultiTransfer,
    jettonTransfer,
    // relayTransfer,
    removeExtension,
    setSignatureAuth,
    signMultiTransaction,
    transfer,
    venomTransfer,
} from './api/transaction';
import {
    buildNftTransferPayload,
    buildNotcoinVoucherExchange,
} from './api/nfts';
import {
    NFT_TRANSFER_TONCOIN_AMOUNT,
    NOTCOIN_VOUCHERS_ADDRESS,
} from './api/constant';
import {
    BuildNftTransferPayloadParams,
    BuildNotcoinVoucherExchangeParams,
    ExtensionParam,
    GetWalletInformationParams,
    JettonMultiTxData,
    JettonTxData,
    SignMultiTransactionForNFTParams,
    SignTonProofParams,
    TransactionPayload,
    TxData,
    ValidateMnemonicParams,
} from './api/types';
import { mnemonicToSeed, validateMnemonic } from 'tonweb-mnemonic';
import { signUtil } from '@okxweb3/crypto-lib';
import { WalletContractV4, WalletContractV5R1 } from './ton';
import {
    Address,
    beginCell,
    Cell,
    Contract,
    storeStateInit,
} from './lib/ton-core';
import nacl from 'tweetnacl';

function checkPrivateKey(privateKeyHex: string): boolean {
    var privateKey = privateKeyHex.startsWith('0x')
        ? privateKeyHex
        : '0x' + privateKeyHex;
    if (!base.isHexString(privateKey)) {
        return false;
    }
    return true;
}

export class TonWallet extends BaseWallet {
    /**
     * Generates a random Ed25519 private key for TON.
     *
     * @returns Hex-encoded 32-byte Ed25519 private key string (no 0x prefix)
     */
    async getRandomPrivateKey(): Promise<any> {
        try {
            return Promise.resolve(
                signUtil.ed25519.ed25519_getRandomPrivateKey(false, 'hex')
            );
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives the TON BIP44 HD path for the given account index.
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); required
     * @returns BIP44 path string, e.g. "m/44'/607'/0'"
     */
    // derive path of okx
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return `m/44'/607'/${param.index}'`;
    }

    /**
     * Derives an Ed25519 private key from a mnemonic phrase, using either a custom HD path or the TON official mnemonic-to-seed derivation.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - Space-separated BIP39 or TON mnemonic phrase
     * @param param.hdPath - Optional BIP44 HD path string; if omitted, uses TON official seed derivation (mnemonicToSeed)
     * @returns Hex-encoded 32-byte Ed25519 private key string (no 0x prefix)
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        try {
            if (param.hdPath) {
                return Promise.resolve(
                    signUtil.ed25519.ed25519_getDerivedPrivateKey(
                        param.mnemonic,
                        param.hdPath,
                        false,
                        'hex'
                    )
                );
            } else {
                // ton official derived path is null
                const seedBytes = await mnemonicToSeed(
                    param.mnemonic.split(` `)
                );
                const seed = base.toHex(seedBytes);
                return Promise.resolve(seed);
            }
        } catch (e) {
            return Promise.reject(GenPrivateKeyError);
        }
    }

    /**
     * Derives a TON wallet address and public key from a private key (seed).
     *
     * @param param - New address parameters
     * @param param.privateKey - Hex-encoded 32-byte Ed25519 private key (seed); must be a valid hex string
     * @param param.addressType - Optional wallet contract version (e.g. `'v4r2'`, `'v5r1'`); defaults to v4r2
     * @returns Object `{ address: string, publicKey: string }` where `address` is the non-bounceable user-friendly TON address
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            if (!base.validateHexString(param.privateKey)) {
                return Promise.reject(NewAddressError);
            }
            const data: NewAddressData = {
                address: getAddressBySeed(
                    param.privateKey.toLowerCase(),
                    param.addressType
                ),
                publicKey: getPubKeyBySeed(param.privateKey.toLowerCase()),
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Validates a TON private key (seed), checking it is a 32-byte non-zero hex string.
     *
     * @param param - Validation parameters
     * @param param.privateKey - Hex-encoded private key string to validate
     * @returns Object `{ isValid: boolean, privateKey: string }` indicating whether the key is valid
     */
    async validPrivateKey(param: ValidPrivateKeyParams): Promise<any> {
        let isValid = true;
        try {
            checkSeed(param.privateKey);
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
     * Validates and parses a TON address, returning format metadata.
     *
     * @param param - Validation parameters
     * @param param.address - TON address string in raw (`0:...`) or user-friendly (base64url) format
     * @returns Object `{ isValid: boolean, isRaw?: boolean, isUserFriendly?: boolean, isBounceable?: boolean, isTestOnly?: boolean, isUrlSafe?: boolean, address?: Address }`
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        // const data: ValidAddressData = {
        //     isValid: validateAddress(param.address),
        //     address: param.address,
        // };
        // return Promise.resolve(data);
        const res = parseAddress(param.address);
        return Promise.resolve(res);
    }

    /**
     * Parses a TON address string and returns its format metadata.
     *
     * @param param - Parameters containing the address to parse
     * @param param.address - TON address string in raw (`0:...`) or user-friendly (base64url) format
     * @returns Object `{ isValid: boolean, isRaw?: boolean, isUserFriendly?: boolean, isBounceable?: boolean, isTestOnly?: boolean, isUrlSafe?: boolean, address?: Address }`
     */
    async parseAddress(param: ValidAddressParams): Promise<any> {
        const res = parseAddress(param.address);
        return Promise.resolve(res);
    }

    async convertAddress(param: ValidAddressParams) {
        const res = convertAddress(param.address);
        return Promise.resolve(res);
    }

    /**
     * Validates a TON mnemonic phrase using the official TON mnemonic validation algorithm.
     *
     * @param param - Validation parameters
     * @param param.mnemonicArray - Array of mnemonic words to validate
     * @param param.password - Optional password used during TON mnemonic generation
     * @returns `true` if the mnemonic is valid, `false` otherwise
     */
    async validateMnemonicOfTon(param: ValidateMnemonicParams): Promise<any> {
        return validateMnemonic(param.mnemonicArray, param.password);
    }

    /**
     * Signs an arbitrary message for TON using Ed25519, delegating to the base class with SignType.ED25519.
     *
     * @param params - Signing parameters (SignCommonMsgParams)
     * @param params.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param params.message - Message object; either `{ walletId: string }` or `{ text: string }`
     * @param params.signType - Optional; always overridden to SignType.ED25519 internally
     * @returns Hex-encoded 64-byte Ed25519 signature string
     */
    async signCommonMsg(params: SignCommonMsgParams): Promise<any> {
        return super.signCommonMsg({
            privateKey: params.privateKey,
            message: params.message,
            signType: SignType.ED25519,
        });
    }

    /**
     * Signs a TON native transfer or Jetton transfer transaction, dispatching on `param.data.type`.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param param.data - Transaction data; must include `type: 'transfer'` (TxData) or `type: 'jettonTransfer'` (JettonTxData)
     * @param param.data.type - `'transfer'` for native TON or `'jettonTransfer'` for Jetton tokens
     * @param param.data.to - Destination address (any valid TON format: raw, bounceable, or non-bounceable)
     * @param param.data.amount - Amount in nanotons as a decimal string (1 TON = 10^9 nanotons)
     * @param param.data.seqno - Current seqno fetched from the wallet contract (replay protection)
     * @param param.data.toIsInit - `true` if destination contract is active; determines bounce flag
     * @param param.data.decimal - Decimals (9 for native TON; varies per Jetton, e.g. 6 for USDT)
     * @param param.data.expireAt - Optional Unix timestamp in seconds for `valid_until`; defaults to now + TRANSFER_TIMEOUT_SEC
     * @param param.data.sendMode - Optional send mode flags (e.g. 1 = PAY_GAS_SEPARATELY, 2 = IGNORE_ERRORS)
     * @param param.data.memo - Optional text comment encoded as TON 0x00000000 opcode prefix
     * @param param.data.walletVersion - Optional wallet contract version: `'v4r2'` (default) or `'v5r1'`
     * @returns Object `{ boc: string, address: string, stateInit?: string }` where `boc` is base64-encoded BoC
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            const data = param.data as TxData;
            const validation = await this.validAddress({ address: data.to });
            if (!validation.isValid) {
                return Promise.reject(ValidAddressError);
            }
            if (data.type == 'transfer') {
                return transfer(param.data as TxData, param.privateKey);
            } else if (data.type == 'jettonTransfer') {
                return jettonTransfer(
                    param.data as JettonTxData,
                    param.privateKey
                );
            }
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Signs a Jetton (TON fungible token) transfer transaction directly, bypassing type dispatch.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param param.data - JettonTxData; `type` must be `'jettonTransfer'`
     * @param param.data.to - Final recipient address (any valid TON format)
     * @param param.data.fromJettonAccount - Sender's Jetton wallet contract address (not the sender's main wallet)
     * @param param.data.amount - Jetton amount in base units as a decimal string
     * @param param.data.decimal - Jetton token decimals (e.g. 6 for USDT, 9 for most Jettons)
     * @param param.data.seqno - Current seqno from the sender's wallet contract
     * @param param.data.toIsInit - `true` if recipient contract is active; affects bounce flag
     * @param param.data.messageAttachedTons - TON attached to the Jetton message for gas, in nanotons (e.g. `'50000000'` = 0.05 TON)
     * @param param.data.invokeNotificationFee - forward_ton_amount for transfer notification, in nanotons
     * @param param.data.queryId - Optional u64 as decimal string; auto-generated if absent
     * @param param.data.expireAt - Optional Unix timestamp in seconds for `valid_until`
     * @param param.data.sendMode - Optional send mode flags
     * @param param.data.memo - Optional text comment
     * @returns Object `{ boc: string, address: string, stateInit?: string }` where `boc` is base64-encoded BoC
     */
    async signJettonTransaction(param: SignTxParams): Promise<any> {
        try {
            return jettonTransfer(param.data as JettonTxData, param.privateKey);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    /**
     * Signs a batched Jetton multi-transfer, producing a single internal message containing multiple Jetton sends (gasless / relay pattern).
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param param.data - JettonMultiTxData; must include `type: 'jettonTransfer'`, `messages[]`, `seqno`, and `authType`
     * @param param.data.messages - Array of Jetton transfer descriptors, each with `to`, `fromJettonAccount`, `amount`, `decimal`, etc.
     * @param param.data.seqno - Current seqno from the sender's wallet contract
     * @param param.data.authType - Auth mode for V5 wallet (`'internal'` for relay/gasless, `'external'` for direct)
     * @param param.data.walletVersion - Optional wallet contract version; `'v5r1'` required for gasless
     * @param param.data.sendMode - Optional send mode flags applied to each internal message
     * @returns Object `{ boc: string, address: string, stateInit?: string }` representing the internal BoC for relay wrapping
     */
    async signJettonMultiTransaction(param: SignTxParams): Promise<any> {
        try {
            return jettonMultiTransfer(
                param.data as JettonMultiTxData,
                param.privateKey
            );
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    // async signRelayTransaction(param: SignTxParams): Promise<any> {
    //     try {
    //         return relayTransfer(param.data as TxData, param.privateKey);
    //     } catch (e) {
    //         return Promise.reject(SignTxError);
    //     }
    // }

    async getWalletInformation(params: GetWalletInformationParams) {
        const { workChain, publicKey, privateKey, walletVersion } = params;
        //const {secretKey, publicKey} = signUtil.ed25519.fromSeed(base.fromHex(seed));
        const chain = workChain == 1 ? 1 : 0;
        let pub: Buffer;
        if (publicKey) {
            pub = base.fromHex(publicKey);
        } else {
            const { publicKey } = signUtil.ed25519.fromSeed(
                base.fromHex(privateKey!)
            );
            pub = Buffer.from(publicKey);
        }
        let wallet: Contract;
        if (
            !walletVersion ||
            walletVersion == 'v4r2' ||
            walletVersion == 'v4R2'
        ) {
            wallet = WalletContractV4.create({
                workchain: chain,
                publicKey: pub,
            });
        } else if (walletVersion == 'v5r1' || walletVersion == 'v5R1') {
            wallet = WalletContractV5R1.create({
                workchain: chain,
                publicKey: pub,
            });
        } else {
            // todo
        }
        const initCode = wallet!.init?.code?.toBoc().toString('base64');
        const initData = wallet!.init?.data?.toBoc().toString('base64');
        const walletAddress = wallet!.address;
        const walletStateInit = beginCell()
            .storeWritable(storeStateInit(wallet!.init!))
            .endCell()
            .toBoc()
            .toString('base64');

        return {
            publicKey: pub.toString('hex'),
            initCode: initCode,
            initData: initData,
            walletStateInit: walletStateInit,
            walletAddress: walletAddress.toString({ bounceable: false }),
        };
    }

    async getTransactionBodyForSimulate(param: SignTxParams) {
        if (param.privateKey) {
            const { publicKey } = signUtil.ed25519.fromSeed(
                base.fromHex(param.privateKey)
            );
            const publicKeyHex = base.toHex(publicKey);
            if (param.data.publicKey && param.data.publicKey != publicKeyHex) {
                throw new Error('public key not pair the private key');
            }
            if (!param.data.publicKey) {
                param.data.publicKey = publicKeyHex;
            }
            param.privateKey = '';
        } else {
            if (!param.data.publicKey) {
                throw new Error('both private key and public key are null');
            }
        }
        const res = await this.signTransaction(param);
        return Promise.resolve(res.boc);
    }

    /**
     * Calculates the normalized hash of a TON external message BoC for transaction identification.
     *
     * @param param - Hash calculation parameters
     * @param param.data - Base64-encoded BoC string of the signed external message
     * @returns Hex-encoded SHA-256 normalized hash string of the external message
     */
    async calcTxHash(param: CalcTxHashParams): Promise<any> {
        try {
            const normHash = calcExternalMessageNormalizedHash(
                param.data as string
            );
            return Promise.resolve(normHash);
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }

    /**
     * Signs a TON Connect authentication proof (TonProof), which is used to prove wallet ownership to a dApp.
     * The signing path is completely separate from transaction signing: the payload is a multi-part buffer
     * SHA-256'd twice (with salt and action string), then signed with Ed25519 via nacl.sign.detached.
     *
     * @param param - TonProof signing parameters (SignTonProofParams)
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param param.walletAddress - The wallet address being authenticated (any valid TON format)
     * @param param.tonProofItem - Proof item string, e.g. `'ton-proof-item-v2/'`
     * @param param.messageAction - Action string baked into the second hash layer, e.g. `'ton-connect'`
     * @param param.messageSalt - Hex-encoded salt prepended before the second SHA-256, e.g. `'ffff'`
     * @param param.proof.timestamp - Unix timestamp in seconds (int64LE in buffer)
     * @param param.proof.domain - The dApp domain string, e.g. `'ton.org.com'`
     * @param param.proof.payload - Arbitrary payload string from the dApp challenge
     * @returns Base64-encoded 64-byte Ed25519 signature
     */
    async signTonProof(param: SignTonProofParams): Promise<any> {
        const { timestamp, domain, payload } = param.proof;

        const timestampBuffer = Buffer.allocUnsafe(8);
        timestampBuffer.writeBigInt64LE(BigInt(timestamp));

        const domainBuffer = Buffer.from(domain);
        const domainLengthBuffer = Buffer.allocUnsafe(4);
        domainLengthBuffer.writeInt32LE(domainBuffer.byteLength);

        const address = Address.parse(param.walletAddress);

        const addressWorkchainBuffer = Buffer.allocUnsafe(4);
        addressWorkchainBuffer.writeInt32BE(address.workChain);

        const addressBuffer = Buffer.concat([
            addressWorkchainBuffer,
            address.hash,
        ]);

        const messageBuffer = Buffer.concat([
            // Buffer.from('ton-proof-item-v2/', 'utf8'),
            Buffer.from(param.tonProofItem, 'utf8'),
            addressBuffer,
            domainLengthBuffer,
            domainBuffer,
            timestampBuffer,
            Buffer.from(payload),
        ]);

        const bufferToSign = Buffer.concat([
            // Buffer.from('ffff', 'hex'),
            Buffer.from(param.messageSalt, 'hex'),
            // Buffer.from('ton-connect', 'utf8'),
            Buffer.from(param.messageAction, 'utf8'),
            Buffer.from(await base.sha256(messageBuffer)),
        ]);

        const { secretKey } = signUtil.ed25519.fromSeed(
            base.fromHex(param.privateKey!)
        );
        const signature = nacl.sign.detached(
            Buffer.from(await base.sha256(bufferToSign)),
            Buffer.from(secretKey)
        );

        // todo do test, following code should work too
        // const signature = signUtil.ed25519.sign(
        //     Buffer.from(await base.sha256(bufferToSign)),
        //     Buffer.from(secretKey),
        // );
        return Promise.resolve(Buffer.from(signature).toString('base64'));
    }

    /**
     * Signs a multi-message TON transaction, sending up to 4 messages in one transaction (V4) or up to 255 (V5R1).
     * Validates all message addresses, auto-detects milliseconds vs seconds in `valid_until`, and enforces per-version message limits.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param param.data - TransactionPayload with the multi-message structure
     * @param param.data.messages - Array of message descriptors; each has `address`, `amount` (nanotons), optional `payload` (base64 or hex cell), `stateInit`, `isBase64Payload`, and `extraFlags`
     * @param param.data.seqno - Current seqno from the sender's wallet contract
     * @param param.data.valid_until - Optional expiry as Unix milliseconds or seconds (auto-converted if >10^10)
     * @param param.data.network - Optional network selector: `'1'` or `'testnet'` for testnet; anything else is mainnet
     * @param param.data.walletVersion - Optional wallet contract version: `'v4r2'` (default, max 4 msgs) or `'v5r1'` (max 255 msgs)
     * @param param.data.publicKey - Optional hex public key; used when privateKey is empty (simulate mode)
     * @returns Object `{ transaction: string, seqno: number, externalMessage: string }` where `transaction` is base64-encoded BoC
     */
    async signMultiTransaction(param: SignTxParams) {
        try {
            const txPayload = param.data as TransactionPayload;

            // Validate all message addresses before processing
            for (const message of txPayload.messages) {
                const validation = await this.validAddress({
                    address: message.address,
                });
                if (!validation.isValid) {
                    return Promise.reject(SignTxError);
                }
            }

            const wallet = getWalletContract(
                txPayload.walletVersion,
                param.data.publicKey ||
                    base.fromHex(getPubKeyBySeed(param.privateKey))
            );

            if (
                wallet instanceof WalletContractV4 &&
                txPayload.messages.length > 4
            ) {
                throw new Error(
                    'Payload contains more than 4 messages, which exceeds limit of WalletContractV4'
                );
            }
            if (
                wallet instanceof WalletContractV5R1 &&
                txPayload.messages.length > 255
            ) {
                throw new Error(
                    'Payload contains more than 255 messages, which exceeds limit of WalletContractV5'
                );
            }
            let validUntil = txPayload.valid_until;
            if (validUntil && validUntil > 10 ** 10) {
                // If milliseconds were passed instead of seconds
                validUntil = Math.round(validUntil / 1000);
            }
            if (validUntil && validUntil < Date.now() / 1000) {
                throw new Error('the confirmation timeout has expired');
            }
            const tonTransferParams: any = [];
            txPayload.messages.forEach((m) => {
                tonTransferParams.push({
                    toAddress: m.address,
                    amount: BigInt(m.amount),
                    payload: m.payload,
                    stateInit: m.stateInit
                        ? Cell.fromBase64(m.stateInit!)
                        : undefined,
                    isBase64Payload: m.isBase64Payload,
                    extraFlags: m.extraFlags,
                });
            });
            const network =
                txPayload.network === '1' || txPayload.network === 'testnet'
                    ? 1
                    : 0;
            return await signMultiTransaction(
                param.privateKey,
                tonTransferParams,
                txPayload.seqno,
                validUntil,
                network,
                txPayload.publicKey,
                undefined,
                txPayload.walletVersion
            );
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    async simulateMultiTransaction(param: SignTxParams) {
        if (param.privateKey) {
            const { publicKey } = signUtil.ed25519.fromSeed(
                base.fromHex(param.privateKey)
            );
            const publicKeyHex = base.toHex(publicKey);
            if (param.data.publicKey && param.data.publicKey != publicKeyHex) {
                throw new Error('public key not pair the private key');
            }
            if (!param.data.publicKey) {
                param.data.publicKey = publicKeyHex;
            }
            param.privateKey = '';
        } else {
            if (!param.data.publicKey) {
                throw new Error('both private key and public key are null');
            }
        }
        return this.signMultiTransaction(param);
    }

    /**
     * Signs a multi-message TON transaction that transfers one or more NFTs, building the NFT transfer payloads automatically.
     * For Notcoin vouchers (identified by collectionAddress matching NOTCOIN_VOUCHERS_ADDRESS), uses the burn/exchange opcode instead.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param param.data - SignMultiTransactionForNFTParams
     * @param param.data.nftAddresses - Array of NFT contract addresses to transfer
     * @param param.data.fromNFTAddress - Sender address used as the excess (response) destination in NFT transfer payload
     * @param param.data.toAddress - Recipient address for the NFT transfer
     * @param param.data.comment - Optional text comment attached to the NFT transfer cell
     * @param param.data.seqno - Current seqno from the sender's wallet contract
     * @param param.data.expireAt - Optional Unix timestamp in seconds for `valid_until`
     * @param param.data.workchain - Optional workchain id (0 for basechain, -1 for masterchain)
     * @param param.data.nfts - Optional array of NFT metadata objects; each may include `collectionAddress` and `index` (for Notcoin burn)
     * @returns Object `{ transaction: string, seqno: number, externalMessage: string }` where `transaction` is base64-encoded BoC
     */
    // todo do test
    async signMultiTransactionForNFT(param: SignTxParams) {
        const data = param.data as SignMultiTransactionForNFTParams;
        const nftAddresses = data.nftAddresses;
        const messages = nftAddresses.map((nftAddress, index) => {
            const nft = data.nfts?.[index];
            const isNotcoinBurn =
                nft?.collectionAddress === NOTCOIN_VOUCHERS_ADDRESS;
            const payload = isNotcoinBurn
                ? buildNotcoinVoucherExchange(
                      data.fromNFTAddress,
                      nftAddress,
                      nft!.index
                  )
                : buildNftTransferPayload(
                      data.fromNFTAddress,
                      data.toAddress,
                      data.comment
                  );

            return {
                payload,
                amount: NFT_TRANSFER_TONCOIN_AMOUNT,
                toAddress: nftAddress,
            };
        });
        return await signMultiTransaction(
            param.privateKey,
            messages,
            data.seqno,
            data.expireAt,
            data.workchain
        );
    }

    // todo do test
    async buildNotcoinVoucherExchange(
        params: BuildNotcoinVoucherExchangeParams
    ) {
        const payload = buildNotcoinVoucherExchange(
            params.fromNFTAddress,
            params.nftAddress,
            params.nftIndex
        );
        return Promise.resolve(payload.toBoc().toString('base64'));
    }

    // todo do test
    async buildNftTransferPayload(params: BuildNftTransferPayloadParams) {
        const payload = buildNftTransferPayload(
            params.fromNFTAddress,
            params.nftAddress,
            params.comment
        );
        return Promise.resolve(payload.toBoc().toString('base64'));
    }

    async addExtension(param: SignTxParams) {
        const res = addExtension(
            param.data as ExtensionParam,
            param.privateKey
        );
        return Promise.resolve(res);
    }
    async removeExtension(param: SignTxParams) {
        const res = removeExtension(
            param.data as ExtensionParam,
            param.privateKey
        );
        return Promise.resolve(res);
    }

    async setSignatureAuth(param: ExtensionParam) {
        const res = setSignatureAuth(param);
        return Promise.resolve(res);
    }
}

export class VenomWallet extends TonWallet {
    /**
     * Derives a Venom network wallet address and public key from a private key (seed).
     *
     * @param param - New address parameters
     * @param param.privateKey - Hex-encoded 32-byte Ed25519 private key (seed)
     * @returns Object `{ address: string, publicKey: string }` where `address` is the raw Venom wallet address (`0:...` format)
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        try {
            const data: NewAddressData = {
                address: getVenomAddressBySeed(param.privateKey),
                publicKey: getPubKeyBySeed(param.privateKey),
            };
            return Promise.resolve(data);
        } catch (e) {
            return Promise.reject(NewAddressError);
        }
    }

    /**
     * Signs a Venom network native transfer transaction using the Venom-specific transfer builder.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Hex-encoded Ed25519 private key (32 bytes, 64 hex chars, no 0x prefix)
     * @param param.data - TxData with Venom transfer fields; `globalId` is required for Venom network identification
     * @param param.data.to - Destination address (raw format `0:...` or user-friendly)
     * @param param.data.amount - Amount in nanotons as a decimal string
     * @param param.data.seqno - Current seqno from the Venom wallet contract
     * @param param.data.toIsInit - `true` if destination contract is active; affects bounce flag
     * @param param.data.globalId - Venom network global id (e.g. `1000` for Venom mainnet)
     * @param param.data.expireAt - Optional Unix timestamp in seconds for `valid_until`
     * @param param.data.memo - Optional text comment
     * @returns Object `{ id: string, body: string }` where `body` is base64-encoded BoC
     */
    // todo do test
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            return venomTransfer(param.data as TxData, param.privateKey);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }
}

export class JettonWallet extends TonWallet {}
