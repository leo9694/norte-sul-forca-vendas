type PhotoJob = {
  signal: AbortSignal;
  run: () => Promise<void>;
  cancel: () => void;
};

export function createCatalogPhotoQueue(limit: number) {
  const pending: PhotoJob[] = [];
  let active = 0;

  function drain() {
    while (active < limit && pending.length) {
      const job = pending.shift()!;
      job.signal.removeEventListener('abort', job.cancel);
      if (job.signal.aborted) continue;
      active++;
      void Promise.resolve().then(job.run).catch(() => {}).finally(() => {
        active--;
        drain();
      });
    }
  }

  return (signal: AbortSignal, run: PhotoJob['run'], urgent = false) => {
    if (signal.aborted) return;
    const job: PhotoJob = {signal, run, cancel: () => {
      const index = pending.indexOf(job);
      if (index !== -1) pending.splice(index, 1);
    }};
    signal.addEventListener('abort', job.cancel, {once:true});
    if (urgent) pending.unshift(job);
    else pending.push(job);
    drain();
  };
}

export const queueCatalogPhoto = createCatalogPhotoQueue(4);
