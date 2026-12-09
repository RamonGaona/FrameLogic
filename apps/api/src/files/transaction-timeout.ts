export function readFilesTransactionTimeout(value: string | undefined): number {
  const timeout = Number(value ?? 30_000);
  if (
    !Number.isSafeInteger(timeout) ||
    timeout < 1 ||
    timeout > 2_147_483_647
  ) {
    throw new Error(
      'FILES_TRANSACTION_TIMEOUT_MS debe estar entre 1 y 2147483647.',
    );
  }
  return timeout;
}
