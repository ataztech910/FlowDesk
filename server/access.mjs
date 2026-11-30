import { createHash, timingSafeEqual } from 'node:crypto';
export class AccessError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const digest = (value) => createHash('sha256').update(value).digest();
export function createWorkspaceAccess({ workspaceId, readerKey, operatorKey } = {}) {
  const valid = (value) =>
    typeof value === 'string' &&
    /^[A-Za-z0-9_-]{43,512}$/.test(value) &&
    Buffer.from(value, 'base64url').length >= 32;
  if (
    typeof workspaceId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(workspaceId) ||
    !valid(readerKey) ||
    !valid(operatorKey) ||
    readerKey === operatorKey
  )
    throw new Error('Workspace access configuration is missing or invalid.');
  const reader = digest(readerKey),
    operator = digest(operatorKey);
  return Object.freeze({
    verify(header, method) {
      const token =
        typeof header === 'string' && /^Bearer [A-Za-z0-9_-]{43,512}$/.test(header)
          ? header.slice(7)
          : '';
      const actual = digest(token);
      const isReader = timingSafeEqual(actual, reader),
        isOperator = timingSafeEqual(actual, operator);
      if (!token || (!isReader && !isOperator))
        throw new AccessError(401, 'unauthenticated', 'Verify workspace access to continue.');
      if (method !== 'GET' && !isOperator)
        throw new AccessError(
          403,
          'forbidden',
          'Reader access cannot save definitions or submit runs.',
        );
      return {
        workspaceId,
        principalId: isOperator ? 'local-operator' : 'local-reader',
        canWrite: isOperator,
        canRun: isOperator,
      };
    },
  });
}
export function workspaceAccessFromEnvironment(env = process.env) {
  return createWorkspaceAccess({
    workspaceId: env['FLOWDESK_WORKSPACE_ID'],
    readerKey: env['FLOWDESK_READER_KEY'],
    operatorKey: env['FLOWDESK_OPERATOR_KEY'],
  });
}
