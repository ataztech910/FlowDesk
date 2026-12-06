export function installShutdown({
  server,
  runs,
  store,
  process: host = process,
  graceMs = 1000,
  timeoutMs = 5000,
}) {
  let stopping;
  const shutdown = () =>
    (stopping ??= (async () => {
      server.acceptingWork = false;
      const closed = new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      const timer = setTimeout(() => server.closeAllConnections(), graceMs);
      timer.unref();
      let deadline;
      try {
        await Promise.race([
          (async () => {
            await runs.shutdown();
            await store.flush();
            await closed;
            await store.flush();
          })(),
          new Promise((_, reject) => {
            deadline = setTimeout(() => reject(Error('Shutdown deadline elapsed.')), timeoutMs);
          }),
        ]);
        return 0;
      } finally {
        clearTimeout(deadline);
        clearTimeout(timer);
        server.closeAllConnections();
      }
    })());
  const signal = () => {
    void shutdown().then(
      () => host.exit(0),
      () => {
        console.error('FlowDesk shutdown failed: work or storage did not settle.');
        host.exit(1);
      },
    );
  };
  host.once('SIGTERM', signal);
  host.once('SIGINT', signal);
  return {
    shutdown,
    dispose() {
      host.off('SIGTERM', signal);
      host.off('SIGINT', signal);
    },
  };
}
