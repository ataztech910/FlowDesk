import { createWorkspaceAccess } from './access.mjs';
export const readerKey = 'test-reader-' + 'R'.repeat(48);
export const operatorKey = 'test-operator-' + 'O'.repeat(48);
export const testAccessEnv = {
  FLOWDESK_WORKSPACE_ID: 'test-workspace',
  FLOWDESK_READER_KEY: readerKey,
  FLOWDESK_OPERATOR_KEY: operatorKey,
};
export const testAccess = () =>
  createWorkspaceAccess({ workspaceId: 'test-workspace', readerKey, operatorKey });
export const authorizedFetch = (url, options = {}) => {
  const headers = new Headers(options.headers);
  if (!headers.has('Authorization')) headers.set('Authorization', 'Bearer ' + operatorKey);
  return globalThis.fetch(url, { ...options, headers });
};
