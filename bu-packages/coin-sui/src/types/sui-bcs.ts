// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import {
  BCS,
  EnumTypeDefinition,
  getSuiMoveConfig,
  StructTypeDefinition,
} from '../bcs';
import { SuiObjectRef } from './objects';
import {TextDecoder, TextEncoder} from "util";

function registerUTF8String(bcs: BCS) {
  bcs.registerType(
    'utf8string',
    (writer, str) => {
      const bytes = Array.from(new TextEncoder().encode(str));
      return writer.writeVec(bytes, (writer, el) => writer.write8(el));
    },
    (reader) => {
      let bytes = reader.readVec((reader) => reader.read8());
      return new TextDecoder().decode(new Uint8Array(bytes));
    },
  );
}

/**
 * A reference to a shared object.
 */
export type SharedObjectRef = {
  /** Hex code as string representing the object id */
  objectId: string;

  /** The version the object was shared at */
  initialSharedVersion: number | string;

  /** Whether reference is mutable */
  mutable: boolean;
};

/**
 * An object argument.
 */
export type ObjectArg =
  | { ImmOrOwned: SuiObjectRef }
  | { Shared: SharedObjectRef }
  | { Receiving: SuiObjectRef };

/**
 * A pure argument.
 */
export type PureArg = { Pure: ArrayLike<number> };

export function isPureArg(arg: any): arg is PureArg {
  return (arg as PureArg).Pure !== undefined;
}

/**
 * An argument for the transaction. It is a 'meant' enum which expects to have
 * one of the optional properties. If not, the BCS error will be thrown while
 * attempting to form a transaction.
 *
 * Example:
 * ```js
 * let arg1: CallArg = { Object: { Shared: {
 *   objectId: '5460cf92b5e3e7067aaace60d88324095fd22944',
 *   initialSharedVersion: 1,
 *   mutable: true,
 * } } };
 * let arg2: CallArg = { Pure: bcs.ser(BCS.STRING, 100000).toBytes() };
 * let arg3: CallArg = { Object: { ImmOrOwned: {
 *   objectId: '4047d2e25211d87922b6650233bd0503a6734279',
 *   version: 1,
 *   digest: 'bCiANCht4O9MEUhuYjdRCqRPZjr2rJ8MfqNiwyhmRgA='
 * } } };
 * ```
 *
 * For `Pure` arguments BCS is required. You must encode the values with BCS according
 * to the type required by the called function. Pure accepts only serialized values
 */
/**
 * SIP-58 FundsWithdrawal sub-types.
 */
export type Reservation = { MaxAmountU64: number | bigint | string };
export type WithdrawalType = { Balance: TypeTag };
export type WithdrawFrom =
  | { Sender: null }
  | { Sponsor: null }
  | { SenderAllowance: { funder: string; allowance: string } };

/**
 * A funds withdrawal argument for SIP-58 address balance transfers.
 */
export type FundsWithdrawalArg = {
  FundsWithdrawal: {
    reservation: Reservation;
    typeArg: WithdrawalType;
    withdrawFrom: WithdrawFrom;
  };
};

export type CallArg = PureArg | { Object: ObjectArg } | FundsWithdrawalArg;

/**
 * Kind of a TypeTag which is represented by a Move type identifier.
 */
export type StructTag = {
  address: string;
  module: string;
  name: string;
  typeParams: TypeTag[];
};

/**
 * Sui TypeTag object. A decoupled `0x...::module::Type<???>` parameter.
 */
export type TypeTag =
  | { bool: null }
  | { u8: null }
  | { u64: null }
  | { u128: null }
  | { address: null }
  | { signer: null }
  | { vector: TypeTag }
  | { struct: StructTag }
  | { u16: null }
  | { u32: null }
  | { u256: null };

// ========== TransactionData ===========

/**
 * The GasData to be used in the transaction.
 */
export type GasData = {
  payment: SuiObjectRef[];
  owner: string; // Gas Object's owner
  price: number;
  budget: number;
};

/**
 * TransactionExpiration
 *
 * Indications the expiration time for a transaction.
 */
type BcsOption<T> = { None: null | true } | { Some: T };
type ExpirationWindow<T> = {
  min_epoch: BcsOption<T>;
  max_epoch: BcsOption<T>;
  min_timestamp_seconds: BcsOption<T>;
  max_timestamp_seconds: BcsOption<T>;
  chain: string;
  nonce: number;
};
export type TransactionExpiration =
  | { None: null }
  | { Epoch: number | string }
  | { ValidDuring: ExpirationWindow<number | bigint | string> }
  | { Validity: ExpirationWindow<number | string> & {
      allowed_proposers: BcsOption<{ epoch: number | string; proposers: number[] }>;
    } };

// Move name of the Vector type.
const VECTOR = 'vector';

// Imported to explicitly tell typescript that types match
type TypeSchema = {
  structs?: { [key: string]: StructTypeDefinition };
  enums?: { [key: string]: EnumTypeDefinition };
  aliases?: { [key: string]: string };
};

const TransactionDataV1 = {
  kind: 'TransactionKind',
  sender: BCS.ADDRESS,
  gasData: 'GasData',
  expiration: 'TransactionExpiration',
};

const ValidDuring = {
  min_epoch: 'Option<u64>',
  max_epoch: 'Option<u64>',
  min_timestamp_seconds: 'Option<u64>',
  max_timestamp_seconds: 'Option<u64>',
  chain: 'ObjectDigest',
  nonce: BCS.U32,
};

const BCS_SPEC: TypeSchema = {
  enums: {
    'Option<T>': {
      None: null,
      Some: 'T',
    },
    ObjectArg: {
      ImmOrOwned: 'SuiObjectRef',
      Shared: 'SharedObjectRef',
      Receiving: 'SuiObjectRef',
    },
    CallArg: {
      Pure: [VECTOR, BCS.U8],
      Object: 'ObjectArg',
      FundsWithdrawal: 'FundsWithdrawal',
    },
    Reservation: {
      MaxAmountU64: BCS.U64,
    },
    WithdrawalType: {
      Balance: 'TypeTag',
    },
    WithdrawFrom: {
      Sender: null,
      Sponsor: null,
      SenderAllowance: { funder: BCS.ADDRESS, allowance: BCS.ADDRESS },
    },
    TypeTag: {
      bool: null,
      u8: null,
      u64: null,
      u128: null,
      address: null,
      signer: null,
      vector: 'TypeTag',
      struct: 'StructTag',
      u16: null,
      u32: null,
      u256: null,
    },
    TransactionKind: {
      // can not be called from sui.js; dummy placement
      // to set the enum counter right for ProgrammableTransact
      ProgrammableTransaction: 'ProgrammableTransaction',
      ChangeEpoch: null,
      Genesis: null,
      ConsensusCommitPrologue: null,
    },
    TransactionExpiration: {
      None: null,
      Epoch: BCS.U64,
      ValidDuring: 'ValidDuring',
      // Append the variant without changing the existing discriminants.
      Validity: 'Validity',
    },
    TransactionData: {
      V1: 'TransactionDataV1',
    },
  },
  structs: {
    SuiObjectRef: {
      objectId: BCS.ADDRESS,
      version: BCS.U64,
      digest: 'ObjectDigest',
    },
    SharedObjectRef: {
      objectId: BCS.ADDRESS,
      initialSharedVersion: BCS.U64,
      mutable: BCS.BOOL,
    },
    StructTag: {
      address: BCS.ADDRESS,
      module: BCS.STRING,
      name: BCS.STRING,
      typeParams: [VECTOR, 'TypeTag'],
    },
    FundsWithdrawal: {
      reservation: 'Reservation',
      typeArg: 'WithdrawalType',
      withdrawFrom: 'WithdrawFrom',
    },
    ValidDuring,
    Validity: {
      ...ValidDuring,
      allowed_proposers: 'Option<AllowedProposers>',
    },
    AllowedProposers: {
      epoch: BCS.U64,
      proposers: [VECTOR, BCS.U32],
    },
    GasData: {
      payment: [VECTOR, 'SuiObjectRef'],
      owner: BCS.ADDRESS,
      price: BCS.U64,
      budget: BCS.U64,
    },
    // Signed transaction data needed to generate transaction digest.
    SenderSignedData: {
      data: 'TransactionData',
      txSignatures: [VECTOR, [VECTOR, BCS.U8]],
    },
    TransactionDataV1,
  },
  aliases: {
    ObjectDigest: BCS.BASE58,
  },
};

const bcs = new BCS({ ...getSuiMoveConfig(), types: BCS_SPEC });
registerUTF8String(bcs);

export { bcs };
