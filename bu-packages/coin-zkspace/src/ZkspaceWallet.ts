import {
    SignTxError,
    SignTxParams,
    ValidAddressError,
    InvalidPrivateKeyError,
} from '@okxweb3/coin-base';
import { EthWallet } from '@okxweb3/coin-ethereum';
import * as zkspace from './index';

export class ZkspaceWallet extends EthWallet {
    /**
     * Signs a ZKSpace L2 transaction using the BabyJubjub (MuSig-Rescue) key derived from the Ethereum private key.
     *
     * Supports two operation types: `transfer` (L2 token transfer) and `changePubkey` (registers the L2 public key
     * hash for a new account — must be executed before any transfer).
     *
     * @param param - Signing parameters
     * @param param.privateKey - 0x-prefixed hex-encoded secp256k1 private key (32 bytes); the L2 BabyJubjub key is derived from this
     * @param param.data - Transaction payload (ZkspaceSignParam)
     * @param param.data.type - Operation type: `'transfer'` or `'changePubkey'`
     * @param param.data.accountId - Rollup-assigned L2 account ID (integer; query from the ZKSpace operator — cannot be derived locally)
     * @param param.data.nonce - L2 account nonce (uint32, starts at 0; strictly sequential — NOT the Ethereum L1 nonce)
     * @param param.data.from - Sender Ethereum address (0x-prefixed, 20 bytes)
     * @param param.data.chainId - Ethereum chain ID used in L2 key derivation (1 for mainnet; different values produce different L2 keys)
     * @param param.data.to - Recipient Ethereum address (0x-prefixed, 20 bytes); required for `transfer`
     * @param param.data.tokenId - L2 token ID (0 = ETH); required for `transfer`
     * @param param.data.tokenSymbol - Human-readable token symbol (e.g. `'ETH'`, `'USDT'`); required for `transfer`
     * @param param.data.decimals - Decimal places of the transfer token; required for `transfer`
     * @param param.data.feeTokenId - L2 token ID used to pay the operator fee; required for `transfer`
     * @param param.data.feeTokenSymbol - Human-readable symbol of the fee token (e.g. `'ZKS'`); required for `transfer`
     * @param param.data.feeDecimals - Decimal places of the fee token; required for `transfer`
     * @param param.data.amounts - Transfer amount as a decimal string in the token's base unit (will be packed to PackedTxAmount — must be packable); required for `transfer`
     * @param param.data.fee - Operator fee as a decimal string in the fee token's base unit (will be packed to PackedFee — must be expressible as 5-bit exponent + 11-bit mantissa); required for `transfer`
     * @returns For `transfer`: `{ tx: { type: 'Transfer', accountId, from, to, token, amount, feeToken, fee, chainId, nonce, signature, txHash }, signature: { type: 'EthereumSignature', signature } }`
     *          For `changePubkey`: `{ type: 'ChangePubKey', accountId, account, newPkHash, nonce, ethSignature, txHash }`
     */
    async signTransaction(param: SignTxParams): Promise<any> {
        try {
            if (!param.privateKey) {
                return Promise.reject(InvalidPrivateKeyError);
            }
            let result;
            const data: ZkspaceSignParam = param.data;
            if (data.type === 'transfer') {
                // Validate recipient and sender addresses
                const toValidation = await this.validAddress({
                    address: data.to,
                });
                const fromValidation = await this.validAddress({
                    address: data.from,
                });
                if (!toValidation.isValid || !fromValidation.isValid) {
                    return Promise.reject(ValidAddressError);
                }
                result = zkspace.transfer(
                    param.privateKey,
                    data.from,
                    data.nonce,
                    data.accountId,
                    data.chainId,
                    data.to,
                    data.tokenId,
                    data.tokenSymbol,
                    data.decimals,
                    data.feeTokenId,
                    data.feeTokenSymbol,
                    data.feeDecimals,
                    data.amounts,
                    data.fee
                );
            } else if (data.type === 'changePubkey') {
                if (
                    data.from == null ||
                    data.nonce == null ||
                    data.accountId == null
                ) {
                    return Promise.reject(SignTxError);
                }
                result = zkspace.changePubkey(
                    param.privateKey,
                    data.from,
                    data.nonce,
                    data.accountId
                );
            } else {
                return Promise.reject(SignTxError);
            }

            // @ts-ignore
            return Promise.resolve(result);
        } catch (e) {
            return Promise.reject(SignTxError);
        }
    }
}

export type ZkspaceTransactionType = 'transfer' | 'changePubkey';
export type ZkspaceSignParam = {
    type: ZkspaceTransactionType;
    accountId: number;
    nonce: number;
    from: string;
    chainId: number;
    to: string;
    tokenId: number;
    tokenSymbol: string;
    decimals: number;
    feeTokenId: number;
    feeTokenSymbol: string;
    feeDecimals: number;
    amounts: string;
    fee: string;
};
