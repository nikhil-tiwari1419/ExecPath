export class AppError extends Error {
  constructor(statusCode, code, message, details = [], isTransient = false) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isTransient = isTransient;
  }
}

export const Errors = {
  unauthorized: (msg = 'Authentication required.') =>
    new AppError(401, 'UNAUTHORIZED', msg),
  forbidden: (msg = 'You do not have permission to perform this action.') =>
    new AppError(403, 'FORBIDDEN', msg),
  notFound: (resource = 'Resource') =>
    new AppError(404, 'NOT_FOUND', `${resource} not found.`),
  conflict: (code, msg, details = []) =>
    new AppError(409, code, msg, details),
  badRequest: (code, msg, details = []) =>
    new AppError(400, code, msg, details),
  validation: (msg = 'Request validation failed.', details = []) =>
    new AppError(400, 'VALIDATION_ERROR', msg, details),
  workflowValidation: (details = []) =>
    new AppError(400, 'WORKFLOW_VALIDATION_FAILED', 'The workflow contains validation errors.', details),
  rateLimited: (msg = 'Too many requests. Please slow down.') =>
    new AppError(429, 'RATE_LIMITED', msg, [], true),
  internal: (msg = 'An unexpected internal error occurred.') =>
    new AppError(500, 'INTERNAL_ERROR', msg),
};
