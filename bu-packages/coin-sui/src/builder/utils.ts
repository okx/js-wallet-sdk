// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { create as superstructCreate, define, Struct } from 'superstruct';

export function create<T, S>(value: T, struct: Struct<T, S>): T {
  return superstructCreate(value, struct);
}

export const SuiAddressInput = define<string>('Sui address', (value) =>
  typeof value === 'string' && /^(?:0x)?[a-f0-9]{1,64}$/i.test(value),
);

export type WellKnownEncoding =
  | {
      kind: 'object';
    }
  | {
      kind: 'pure';
      type: string;
    };

export const TRANSACTION_TYPE = Symbol('transaction-argument-type');
