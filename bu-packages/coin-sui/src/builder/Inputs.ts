// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import {
  any,
  array,
  assert,
  boolean,
  Infer,
  integer,
  object,
  string,
  union,
} from 'superstruct';
import {
  normalizeSuiAddress,
  ObjectId,
  SharedObjectRef,
  SuiObjectRef,
  WithdrawFrom,
} from '../types';
import { TypeTagSerializer } from '../signers/txn-data-serializers/type-tag-serializer';
import { builder } from './bcs';
import { SuiAddressInput } from './utils';

const ObjectArg = union([
  object({ ImmOrOwned: SuiObjectRef }),
  object({ Receiving: SuiObjectRef }),
  object({
    Shared: object({
      objectId: string(),
      initialSharedVersion: union([integer(), string()]),
      mutable: boolean(),
    }),
  }),
]);

export const PureCallArg = object({ Pure: array(integer()) });
export const ObjectCallArg = object({ Object: ObjectArg });
export const FundsWithdrawalCallArg = object({
  FundsWithdrawal: object({
    reservation: any(),
    typeArg: any(),
    withdrawFrom: any(),
  }),
});
export type PureCallArg = Infer<typeof PureCallArg>;
export type ObjectCallArg = Infer<typeof ObjectCallArg>;
export type FundsWithdrawalCallArg = Infer<typeof FundsWithdrawalCallArg>;

export const BuilderCallArg = union([
  PureCallArg,
  ObjectCallArg,
  FundsWithdrawalCallArg,
]);
export type BuilderCallArg = Infer<typeof BuilderCallArg>;

export const Inputs = {
  Pure(data: unknown, type?: string): PureCallArg {
    return {
      Pure: Array.from(
        data instanceof Uint8Array ? data : builder.ser(type!, data).toBytes(),
      ),
    };
  },
  ObjectRef(ref: SuiObjectRef): ObjectCallArg {
    return { Object: { ImmOrOwned: ref } };
  },
  SharedObjectRef(ref: SharedObjectRef): ObjectCallArg {
    return { Object: { Shared: ref } };
  },
  FundsWithdrawal(
    amount: bigint | string,
    typeStr: string,
    withdrawFrom: 'Sender' | 'Sponsor' | WithdrawFrom = 'Sender',
  ): FundsWithdrawalCallArg {
    const typeTag = TypeTagSerializer.parseFromStr(typeStr, true);
    let source = typeof withdrawFrom === 'string' ? { [withdrawFrom]: null } : withdrawFrom;
    if (typeof withdrawFrom !== 'string' && 'SenderAllowance' in withdrawFrom) {
      const { funder, allowance } = withdrawFrom.SenderAllowance;
      assert(funder, SuiAddressInput);
      assert(allowance, SuiAddressInput);
      source = {
        SenderAllowance: {
          funder: normalizeSuiAddress(funder),
          allowance: normalizeSuiAddress(allowance),
        },
      };
    }
    return {
      FundsWithdrawal: {
        reservation: { MaxAmountU64: String(amount) },
        typeArg: { Balance: typeTag },
        withdrawFrom: source,
      },
    };
  },
};

export function getIdFromCallArg(arg: ObjectId | ObjectCallArg) {
  if (typeof arg === 'string') {
    return normalizeSuiAddress(arg);
  }
  if ('ImmOrOwned' in arg.Object) {
    return arg.Object.ImmOrOwned.objectId;
  }
  if ('Receiving' in arg.Object) {
    return arg.Object.Receiving.objectId;
  }
  return arg.Object.Shared.objectId;
}

export function getSharedObjectInput(
  arg: BuilderCallArg,
): SharedObjectRef | undefined {
  return typeof arg === 'object' && 'Object' in arg && 'Shared' in arg.Object
    ? arg.Object.Shared
    : undefined;
}

export function isSharedObjectInput(arg: BuilderCallArg): boolean {
  return !!getSharedObjectInput(arg);
}

export function isMutableSharedObjectInput(arg: BuilderCallArg): boolean {
  return getSharedObjectInput(arg)?.mutable ?? false;
}
