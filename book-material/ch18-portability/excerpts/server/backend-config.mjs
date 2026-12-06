import { isIP } from 'node:net';
export function backendConfig(environment = process.env) {
  const host = environment.HOST ?? '127.0.0.1';
  const port = environment.PORT ?? '4312';
  const agentRuntime = environment.AGENT_RUNTIME ?? 'local-cli';
  if (
    typeof host !== 'string' ||
    host.length > 253 ||
    (!isIP(host) &&
      !/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(
        host,
      ))
  )
    throw Error('Invalid HOST configuration.');
  if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) throw Error('Invalid PORT configuration.');
  if (!['local-cli', 'api-key'].includes(agentRuntime))
    throw Error('Invalid AGENT_RUNTIME configuration.');
  if (
    environment.FLOWDESK_EXECUTOR &&
    !['educational-v1', 'adk-kitana-claude-v1'].includes(environment.FLOWDESK_EXECUTOR)
  )
    throw Error('Invalid FLOWDESK_EXECUTOR configuration.');
  return Object.freeze({ host, port: Number(port), agentRuntime });
}
