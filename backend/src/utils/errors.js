class AppError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR', details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function notFound(message = 'Registro não encontrado.') {
  return new AppError(404, message, 'NOT_FOUND');
}

module.exports = { AppError, notFound };
