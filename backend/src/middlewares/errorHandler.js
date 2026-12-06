const { ZodError } = require('zod');

function errorHandler(error, req, res, next) {
  const validationError = error instanceof ZodError;
  const status = validationError ? 400 : error.status || (error.code === '23505' ? 409 :
    error.code === '23503' ? 409 : error.code === '23514' ? 400 : 500);
  const code = validationError ? 'VALIDATION_ERROR' : error.code === '23505' ? 'DUPLICATE' :
    error.code === '23503' ? 'RELATED_RECORD' :
      error.code === '23514' ? 'CONSTRAINT_VIOLATION' : error.code || 'INTERNAL_ERROR';
  const message = validationError ? 'Dados inválidos.' : error.message;
  const details = validationError
    ? error.issues.map(({ path, code: issueCode, message: issueMessage }) => ({
      path, code: issueCode, message: issueMessage
    }))
    : undefined;

  console.error(
    `[API ERROR] ${new Date().toISOString()} ${req.method} ${req.originalUrl} ${status} ${code}: ${message}`,
    details ? JSON.stringify(details) : '',
    status >= 500 ? error.stack || '' : ''
  );

  if (res.headersSent) return next(error);
  if (validationError) {
    return res.status(400).json({
      success: false,
      error: {
        code,
        message,
        details
      }
    });
  }

  const responseMessage = status >= 500 ? 'Erro interno do servidor.' : message;
  return res.status(status).json({
    success: false,
    error: { code, message: responseMessage, ...(error.details ? { details: error.details } : {}) }
  });
}

module.exports = errorHandler;
