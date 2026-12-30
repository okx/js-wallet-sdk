import {
    BaseWallet,
    CalcTxHashError,
    CalcTxHashParams,
    DerivePriKeyParams,
    GenPrivateKeyError,
    GetDerivedPathParam,
    NewAddressParams,
    SignCommonMsgParams,
    SignTxError,
    SignTxParams,
    SignType,
    ValidAddressParams,
    ValidPrivateKeyData,
    ValidPrivateKeyParams,
} from '@okxweb3/coin-base';
import * as zcash from './zcash';
import { ZcashSignTxData } from './types';
import { bip32, bip39 } from '@okxweb3/crypto-lib';
import * as bitcoin from '@okxweb3/coin-bitcoin';

const DEFAULT_CONSENSUS_BRANCH_ID = 0x37a5165b; // NU6.3 Ironwood (current); bump on future network upgrade

function parseConsensusBranchId(value?: string): number {
    if (!value) {
        return DEFAULT_CONSENSUS_BRANCH_ID;
    }
    const hex = value.replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]{1,8}$/.test(hex)) {
        throw new Error('Invalid consensusBranchId');
    }
    const parsed = parseInt(hex, 16);
    if (parsed === 0) {
        throw new Error('Invalid consensusBranchId');
    }
    return parsed;
}

export class ZcashWallet extends BaseWallet {
    network(): zcash.Network {
        return zcash.MAINNET;
    }

    getPrivateKey(wif: string) {
        return bitcoin.wif.decode(wif, this.network().wif).privateKey;
    }

    /**
     * Returns the BIP44 HD derivation path for Zcash (coin type 133).
     *
     * @param param - Derivation path parameters
     * @param param.index - Account index (0-based); determines the last path component
     * @returns BIP44 path string, e.g. "m/44'/133'/0'/0/0"
     */
    async getDerivedPath(param: GetDerivedPathParam): Promise<any> {
        return Promise.resolve(`m/44'/133'/0'/0/${param.index}`);
    }

    /**
     * Derives a WIF-encoded private key from a mnemonic phrase and HD path.
     *
     * @param param - Derivation parameters
     * @param param.mnemonic - BIP39 mnemonic phrase used to generate the master seed
     * @param param.hdPath - BIP44 HD path string (e.g. "m/44'/133'/0'/0/0") used to derive the child key
     * @returns WIF-encoded private key string for the derived child key (Zcash mainnet WIF format)
     */
    async getDerivedPrivateKey(param: DerivePriKeyParams): Promise<any> {
        let network = this.network();
        return bip39
            .mnemonicToSeedV2(param.mnemonic)
            .then((masterSeed) => {
                let childKey = bip32.fromSeedV2(masterSeed, param.hdPath);
                if (!childKey.privateKey) {
                    return Promise.reject(GenPrivateKeyError);
                }
                const wif = bitcoin.wif.encode(
                    network.wif,
                    Buffer.from(childKey.privateKey),
                    true
                );
                return Promise.resolve(wif);
            })
            .catch((e) => {
                return Promise.reject(GenPrivateKeyError);
            });
    }

    async validPrivateKey(param: ValidPrivateKeyParams) {
        let isValid: boolean;
        try {
            this.getPrivateKey(param.privateKey);
            isValid = true;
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
     * Derives a Zcash transparent address and compressed public key from a WIF private key.
     *
     * @param param - Address generation parameters
     * @param param.privateKey - WIF-encoded Zcash private key (mainnet keys start with 'K' or 'L')
     * @returns Object with shape `{ address: string, publicKey: string }` where address is a
     *   Base58Check-encoded transparent P2PKH address (mainnet prefix "t1") and publicKey is
     *   the 33-byte compressed secp256k1 public key as a hex string
     */
    async getNewAddress(param: NewAddressParams): Promise<any> {
        const wif = this.getPrivateKey(param.privateKey);
        const address = zcash.skToAddr(wif, this.network().p2pkhPrefix);
        return Promise.resolve(address);
    }

    /**
     * Validates whether a string is a well-formed Zcash transparent address for the active network.
     *
     * @param param - Validation parameters
     * @param param.address - The address string to validate (transparent P2PKH "t1..." or P2SH "t3..." on mainnet)
     * @returns Object with shape `{ isValid: boolean, address: string }` where isValid is true
     *   if the address has a valid Base58Check encoding and a recognised network prefix
     */
    async validAddress(param: ValidAddressParams): Promise<any> {
        const isValid = zcash.isValidAddr(param.address, this.network());
        return Promise.resolve({
            isValid: isValid,
            address: param.address,
        });
    }

    /**
     * Signs a Zcash transparent UTXO transaction and returns the serialized hex string.
     *
     * @param param - Signing parameters
     * @param param.privateKey - Zcash WIF-encoded private key (mainnet keys start with 'K' or 'L'; uses Zcash-specific WIF version byte, not Bitcoin's)
     * @param param.data - Transaction data of type ZcashSignTxData
     * @param param.data.address - Change address (transparent t1... P2PKH or t3... P2SH) that receives leftover funds
     * @param param.data.inputs - Array of UTXOs to spend; each entry has txId (hex), vOut (index), address, and amount in zatoshi (1 ZEC = 100,000,000 zatoshi)
     * @param param.data.outputs - Array of recipients; each entry has address and amount in zatoshi
     * @param param.data.version - Zcash transaction version (4 for Sapling/pre-NU5, 5 for NU5+); defaults to v5 if omitted
     * @param param.data.consensusBranchId - Consensus branch ID as a big-endian hex string ("0x" optional); parsed to a uint32 and written little-endian into the sighash. Optional; when omitted or empty, defaults to the current-active NU6.2 branch id (0x5437f330)
     * @param param.data.height - Expiry height used to compute nExpiryHeight
     * @param param.data.dust - Minimum output amount in zatoshi below which outputs are dropped (defaults to 546)
     * @param param.data.feeRate - Fee tier multiplier: 1 (min) to 4 (max); each tier adds 10,000 zatoshi per input (default 1 = 10,000 zatoshi)
     * @returns Serialized signed transaction as a lowercase hex string
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            const data: ZcashSignTxData = param.data;
            const consensusBranchId = parseConsensusBranchId(
                data.consensusBranchId
            );
            const tx = zcash.buildTx(
                data.address,
                data.inputs,
                data.outputs,
                consensusBranchId,
                this.network(),
                data.version,
                data.height,
                data.dust,
                data.feeRate
            );
            const wif = this.getPrivateKey(param.privateKey);
            const signedTx = await zcash.signTx(wif, tx);
            const serializedTx = zcash.serializeTx(signedTx);
            return Promise.resolve(serializedTx);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }

    async estimateFee(param: SignTxParams): Promise<number> {
        const data: ZcashSignTxData = param.data;
        const consensusBranchId = data.consensusBranchId
            ? parseConsensusBranchId(data.consensusBranchId)
            : 0;
        const { fee } = zcash.buildTx(
            data.address,
            data.inputs,
            data.outputs,
            consensusBranchId,
            this.network(),
            data.version,
            data.height,
            data.dust,
            data.feeRate // 1、2、3、4
        );
        return Promise.resolve(fee);
    }

    async calcTxHash(param: CalcTxHashParams): Promise<string> {
        try {
            return Promise.resolve(zcash.calcTxHash(param.data as string));
        } catch (e) {
            return Promise.reject(CalcTxHashError);
        }
    }

    /**
     * Signs an arbitrary message using secp256k1 ECDSA with the Zcash transparent key.
     *
     * @param params - Signing parameters (SignCommonMsgParams)
     * @param params.privateKey - Zcash WIF-encoded private key (mainnet keys start with 'K' or 'L')
     * @param params.message - The message payload to sign; may be a string, object, or any JSON-serializable value
     * @param params.signType - Optional sign type enum; always overridden to SignType.Secp256k1 internally
     * @returns Hex-encoded secp256k1 signature (64-byte compact format: 32-byte r + 32-byte s, prefixed with recovery id byte)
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
        let wif = this.getPrivateKey(params.privateKey);
        return super.signCommonMsg({
            privateKey: params.privateKey,
            privateKeyHex: wif.toString('hex'),
            publicKey: publicKey,
            addressType: params.addressType,
            message: params.message,
            signType: SignType.Secp256k1,
        });
    }
}

// Zcash Testnet Wallet
export class ZcashTestnetWallet extends ZcashWallet {
    network(): zcash.Network {
        return zcash.TESTNET;
    }
}
