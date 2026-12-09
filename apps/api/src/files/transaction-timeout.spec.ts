import { describe, expect, it } from 'vitest';
import { readFilesTransactionTimeout } from './transaction-timeout.js';

describe('Plazo de transacción de Archivos', () => {
  it.each([
    [undefined, 30_000],
    ['1', 1],
    ['30000', 30_000],
    ['2147483647', 2_147_483_647],
  ] as const)('acepta %s como %i ms', (value, expected) => {
    expect(readFilesTransactionTimeout(value)).toBe(expected);
  });
  it.each(['', '0', '-1', 'NaN', 'abc', '1.5', '2147483648', 'Infinity'])(
    'rechaza %j',
    (value) => {
      expect(() => readFilesTransactionTimeout(value)).toThrow(
        'FILES_TRANSACTION_TIMEOUT_MS',
      );
    },
  );
});
