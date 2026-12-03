const pending = new Map<string, Promise<void>>();

export function isConcurrentSankhyaRead(error: unknown) {
  return error instanceof Error && /cancelado por situação de concorrência|mesma sessão HTTP fez a requisição duas vezes simultaneamente/i.test(error.message);
}

// The ERP rejects overlapping DbExplorer calls on the same HTTP session.
export function queueSankhyaRead<T>(sessionId: string, signal: AbortSignal, read: () => Promise<T>): Promise<T> {
  const task = (pending.get(sessionId) ?? Promise.resolve()).then(async () => {
    signal.throwIfAborted();
    try {
      return await read();
    } catch (error) {
      if (!isConcurrentSankhyaRead(error)) throw error;
      // A read outside this dashboard queue may still be finishing.
      await new Promise(resolve => setTimeout(resolve, 300));
      signal.throwIfAborted();
      return read();
    }
  });
  const tail = task.then(() => {}, () => {});
  pending.set(sessionId, tail);
  void tail.then(() => {
    if (pending.get(sessionId) === tail) pending.delete(sessionId);
  });
  return task;
}
