/**
 * @typedef {object} AgentRuntime
 * @property {string} executor
 * @property {(workflow:object, personas:object[])=>void} admit
 * @property {()=>Promise<object|undefined>} ready
 * @property {(run:object, execute?:Function)=>{result:Promise<object>,cancel:()=>Promise<void>,readonly status:string}} start
 * Result resolves to the existing terminal run contract. cancel settles owned
 * work before resolving; an unconfirmed settlement rejects. No raw diagnostics
 * or credentials form part of the domain result.
 */
export function withAgentRuntime(adapter) {
  return {
    ...adapter,
    start(run, execute = adapter.execute) {
      const controller = new AbortController();
      let status = 'running';
      const result = Promise.resolve()
        .then(() => {
          controller.signal.throwIfAborted();
          return execute(run, { signal: controller.signal });
        })
        .then(
          (value) => {
            status = controller.signal.aborted ? 'cancelled' : 'completed';
            return value;
          },
          (error) => {
            status = controller.signal.aborted ? 'cancelled' : 'failed';
            throw error;
          },
        );
      // A caller may cancel before attaching its result handler.
      result.catch(() => {});
      return {
        result,
        get status() {
          return status;
        },
        async cancel() {
          controller.abort();
          try {
            await result;
          } catch (error) {
            if (error?.constructor?.name === 'ExecutionSettlementError') throw error;
          }
        },
      };
    },
  };
}
