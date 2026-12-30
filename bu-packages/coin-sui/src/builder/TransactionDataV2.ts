import {
  array, assert, boolean, define, Infer, literal, nullable, object, optional,
  refine, string, Struct, tuple, union,
} from 'superstruct';
import { fromB58, fromB64, toB64 } from '../bcs';
import { normalizeSuiAddress, SUI_ADDRESS_LENGTH } from '../types';
import { TypeTagSerializer } from '../signers/txn-data-serializers/type-tag-serializer';
import { BuilderCallArg, Inputs } from './Inputs';
import type { SerializedTransactionDataBuilder, TransactionExpiration } from './TransactionBlockData';
import { TransactionArgument, TransactionType } from './Transactions';
import { SuiAddressInput as Address } from './utils';

const U64_MAX = (1n << 64n) - 1n;
const U64_LITERALS = [
  /^[+-]?0*[0-9]{1,20}$/,
  /^0x0*[a-f0-9]{1,16}$/i,
  /^0o0*[0-7]{1,22}$/i,
  /^0b0*[01]{1,64}$/i,
];
export const JsonU64 = define<string | number>('u64', (value) => {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0;
  if (typeof value !== 'string') return false;
  const text = value.trim();
  if (!U64_LITERALS.some((pattern) => pattern.test(text))) return false;
  const integer = BigInt(text);
  return integer >= 0n && integer <= U64_MAX;
});

const unsignedInt = (bits: 16 | 32) =>
  define<number>(`u${bits}`, (value) =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 2 ** bits,
  );

const U16 = unsignedInt(16);
const U32 = unsignedInt(32);
const Digest = define<string>('32-byte base58 digest', (value) =>
  typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) &&
    fromB58(value).length === 32,
);
const Bytes = define<string>('base64 bytes', (value) => {
  if (typeof value !== 'string') return false;
  const compact = value.replace(/[\t\n\f\r ]/g, '');
  const padded = toB64(fromB64(compact));
  return compact === padded || compact === padded.replace(/=+$/, '');
});
const MoveIdentifier = define<string>('Move identifier', (value) =>
  typeof value === 'string' && /^[a-z_][a-z0-9_]*$/i.test(value),
);
const MoveType = define<string>('Move type tag', (value) => {
  if (typeof value !== 'string') return false;
  try {
    TypeTagSerializer.parseFromStr(value);
    return true;
  } catch {
    return false;
  }
});

const AllowedProposers = object({
  epoch: JsonU64,
  proposers: refine(array(U32), 'nonempty, increasing proposer indices', (indices) =>
    indices.length > 0 && indices.every((index, i) => i === 0 || indices[i - 1] < index),
  ),
});

const bcsOption = <T>(value: Struct<T, any>) =>
  union([object({ Some: value }), object({ None: union([literal(null), literal(true)]) })]);

const tagged = <K extends string, T, S>(kind: K, value: Struct<T, S>) =>
  object({ ...({ [kind]: value } as Record<K, Struct<T, S>>), $kind: optional(literal(kind)) });

export const ValidityExpiration = object({
  Validity: object({
    min_epoch: bcsOption(JsonU64),
    max_epoch: bcsOption(JsonU64),
    min_timestamp_seconds: bcsOption(JsonU64),
    max_timestamp_seconds: bcsOption(JsonU64),
    chain: Digest,
    nonce: U32,
    allowed_proposers: bcsOption(AllowedProposers),
  }),
});

const validityWindow = {
  minEpoch: nullable(JsonU64),
  maxEpoch: nullable(JsonU64),
  minTimestamp: nullable(JsonU64),
  maxTimestamp: nullable(JsonU64),
  chain: Digest,
  nonce: U32,
};
const ValidDuring = object(validityWindow);
const Expiration = union([
  tagged('None', literal(true)),
  tagged('Epoch', JsonU64),
  tagged('ValidDuring', ValidDuring),
  tagged('Validity', object({ ...validityWindow, allowedProposers: optional(nullable(AllowedProposers)) })),
]);

const Ref = object({ objectId: Address, version: JsonU64, digest: Digest });
const Input = union([
  tagged('Pure', object({ bytes: Bytes })),
  tagged('Object', union([
    tagged('ImmOrOwnedObject', Ref),
    tagged('SharedObject', object({ objectId: Address, initialSharedVersion: JsonU64, mutable: boolean() })),
    tagged('Receiving', Ref),
  ])),
  tagged('FundsWithdrawal', object({
    reservation: tagged('MaxAmountU64', JsonU64),
    typeArg: tagged('Balance', MoveType),
    withdrawFrom: union([
      tagged('Sender', literal(true)),
      tagged('Sponsor', literal(true)),
      tagged('SenderAllowance', object({ funder: Address, allowance: Address })),
    ]),
  })),
]);

const Argument = union([
  tagged('GasCoin', literal(true)),
  object({
    Input: U16,
    $kind: optional(literal('Input')),
    type: optional(union([literal('pure'), literal('object'), literal('withdrawal')])),
  }),
  tagged('Result', U16),
  tagged('NestedResult', tuple([U16, U16])),
]);
const Command = union([
  tagged('MoveCall', object({
    package: Address, module: MoveIdentifier, function: MoveIdentifier,
    typeArguments: array(MoveType), arguments: array(Argument),
    // Resolved inputs already contain the BCS bytes or object references needed by the builder.
    _argumentTypes: optional(nullable(array())),
  })),
  tagged('TransferObjects', object({ objects: array(Argument), address: Argument })),
  tagged('SplitCoins', object({ coin: Argument, amounts: array(Argument) })),
  tagged('MergeCoins', object({ destination: Argument, sources: array(Argument) })),
  tagged('Publish', object({ modules: array(Bytes), dependencies: array(Address) })),
  tagged('MakeMoveVec', object({ type: nullable(MoveType), elements: array(Argument) })),
  tagged('Upgrade', object({
    modules: array(Bytes), dependencies: array(Address), package: Address, ticket: Argument,
  })),
]);

const V2 = object({
  version: literal(2),
  sender: optional(nullable(Address)),
  expiration: optional(nullable(Expiration)),
  gasData: object({
    budget: nullable(JsonU64), price: nullable(JsonU64),
    owner: nullable(Address), payment: nullable(array(Ref)),
  }),
  inputs: array(Input),
  commands: array(Command),
  digest: optional(nullable(string())),
});

function option<T>(value: T | null | undefined): { None: null } | { Some: T } {
  return value == null ? { None: null } : { Some: value };
}

function restoreExpiration(expiration: Infer<typeof V2>['expiration']): TransactionExpiration {
  if (!expiration) return expiration;
  if ('None' in expiration) return { None: expiration.None };
  if ('Epoch' in expiration) return { Epoch: expiration.Epoch };

  const window = 'Validity' in expiration ? expiration.Validity : expiration.ValidDuring;
  const fields = {
    min_epoch: option(window.minEpoch),
    max_epoch: option(window.maxEpoch),
    min_timestamp_seconds: option(window.minTimestamp),
    max_timestamp_seconds: option(window.maxTimestamp),
    chain: window.chain,
    nonce: window.nonce,
  };
  if ('Validity' in expiration) {
    return { Validity: { ...fields, allowed_proposers: option(expiration.Validity.allowedProposers) } };
  }
  return { ValidDuring: fields };
}

function restoreRef<T extends { objectId: string }>(ref: T): T {
  return { ...ref, objectId: normalizeSuiAddress(ref.objectId) };
}

function restoreInput(input: Infer<typeof Input>): BuilderCallArg {
  if ('Pure' in input) return Inputs.Pure(fromB64(input.Pure.bytes));
  if ('FundsWithdrawal' in input) {
    const { reservation, typeArg, withdrawFrom } = input.FundsWithdrawal;
    const amount = BigInt(reservation.MaxAmountU64).toString();
    const source = 'SenderAllowance' in withdrawFrom
      ? withdrawFrom
      : 'Sponsor' in withdrawFrom ? 'Sponsor' : 'Sender';
    return Inputs.FundsWithdrawal(amount, typeArg.Balance, source);
  }

  const ref = input.Object;
  if ('ImmOrOwnedObject' in ref) return Inputs.ObjectRef(restoreRef(ref.ImmOrOwnedObject));
  if ('SharedObject' in ref) return Inputs.SharedObjectRef(restoreRef(ref.SharedObject));
  return { Object: { Receiving: restoreRef(ref.Receiving) } };
}

function getResultCount(command: Infer<typeof Command>): number | undefined {
  if ('MoveCall' in command) return undefined;
  if ('SplitCoins' in command) return command.SplitCoins.amounts.length;
  if ('TransferObjects' in command || 'MergeCoins' in command) return 0;
  return 1;
}

function restoreCommand(
  commands: Infer<typeof Command>[], inputs: BuilderCallArg[], commandIndex: number,
): TransactionType {
  const command = commands[commandIndex];
  function argument(arg: Infer<typeof Argument>): TransactionArgument {
    if ('GasCoin' in arg) return { kind: 'GasCoin' };
    if ('Input' in arg) {
      if (arg.Input >= inputs.length) throw new Error(`Sui command ${commandIndex}: missing input ${arg.Input}`);
      return { kind: 'Input', index: arg.Input };
    }
    const index = 'Result' in arg ? arg.Result : arg.NestedResult[0];
    if (index >= commandIndex) throw new Error(`Sui command ${commandIndex}: invalid result reference ${index}`);
    const resultCount = getResultCount(commands[index]);
    if ('Result' in arg) {
      if (resultCount !== undefined && resultCount !== 1) {
        throw new Error(`Sui command ${commandIndex}: expected exactly one result from command ${index}, got ${resultCount}`);
      }
      return { kind: 'Result', index };
    }

    const resultIndex = arg.NestedResult[1];
    if (resultCount !== undefined && resultIndex >= resultCount) {
      throw new Error(`Sui command ${commandIndex}: invalid nested result reference ${index}.${resultIndex}`);
    }
    return { kind: 'NestedResult', index, resultIndex };
  }
  function fixedPureArgument(arg: Infer<typeof Argument>, field: string, size: number): TransactionArgument {
    const restored = argument(arg);
    if (restored.kind === 'Input') {
      const input = inputs[restored.index];
      if (!('Pure' in input) || input.Pure.length !== size) {
        throw new Error(`Sui command ${commandIndex}: ${field} input ${restored.index} must be ${size} Pure bytes`);
      }
    }
    return restored;
  }
  function packageData({ modules, dependencies }: {
    modules: string[];
    dependencies: string[];
  }) {
    return {
      modules: modules.map((bytes) => Array.from(fromB64(bytes))),
      dependencies: dependencies.map((id) => normalizeSuiAddress(id)),
    };
  }

  if ('MoveCall' in command) {
    const call = command.MoveCall;
    return {
      kind: 'MoveCall',
      target: `${normalizeSuiAddress(call.package)}::${call.module}::${call.function}`,
      typeArguments: call.typeArguments,
      arguments: call.arguments.map(argument),
    };
  }
  if ('TransferObjects' in command) {
    const { objects, address } = command.TransferObjects;
    return {
      kind: 'TransferObjects',
      objects: objects.map(argument),
      address: fixedPureArgument(address, 'TransferObjects.address', SUI_ADDRESS_LENGTH),
    };
  }
  if ('SplitCoins' in command) {
    const { coin, amounts } = command.SplitCoins;
    return {
      kind: 'SplitCoins',
      coin: argument(coin),
      amounts: amounts.map((amount) => fixedPureArgument(amount, 'SplitCoins.amounts', 8)),
    };
  }
  if ('MergeCoins' in command) {
    const { destination, sources } = command.MergeCoins;
    return { kind: 'MergeCoins', destination: argument(destination), sources: sources.map(argument) };
  }
  if ('Publish' in command) return { kind: 'Publish', ...packageData(command.Publish) };
  if ('MakeMoveVec' in command) {
    const { type, elements } = command.MakeMoveVec;
    return { kind: 'MakeMoveVec', type: option(type), objects: elements.map(argument) };
  }
  return {
    kind: 'Upgrade',
    ...packageData(command.Upgrade),
    package: normalizeSuiAddress(command.Upgrade.package),
    ticket: argument(command.Upgrade.ticket),
  };
}

/** Restore only inputs and commands that the offline builder can fully encode. */
export function restoreV2(data: unknown): SerializedTransactionDataBuilder {
  assert(data, V2);
  const { sender, expiration, gasData, inputs, commands } = data;
  const inputValues = inputs.map(restoreInput);
  return {
    version: 1,
    sender: sender == null ? undefined : normalizeSuiAddress(sender),
    expiration: restoreExpiration(expiration),
    gasConfig: {
      budget: gasData.budget == null ? undefined : BigInt(gasData.budget).toString(),
      price: gasData.price == null ? undefined : BigInt(gasData.price).toString(),
      owner: gasData.owner == null ? undefined : normalizeSuiAddress(gasData.owner),
      payment: gasData.payment?.map(restoreRef),
    },
    inputs: inputValues.map((value, index) => ({
      kind: 'Input', index, type: 'Pure' in value ? 'pure' : 'object', value,
    })),
    transactions: commands.map((_, index) => restoreCommand(commands, inputValues, index)),
  };
}
