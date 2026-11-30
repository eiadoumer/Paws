// Shared error type and response shape, matching Shawki's listing module:
//   { "error": { "message": "...", "fields": { "email": "..." } } }
export class ApiError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// Express error handler. Known ApiErrors keep their status and message; anything
// unexpected becomes a generic 500 so internal database errors never reach clients.
export function errorHandler(error, _req, res, _next) {
  let status = Number.isInteger(error.status) ? error.status : 500;
  let message = error.message;

  if (error.type === 'entity.parse.failed') { status = 400; message = 'Send valid JSON.'; }
  else if (error.type === 'entity.too.large') { status = 413; message = 'The request is too large.'; }
  else if (!(error instanceof ApiError)) {
    if (status >= 500) console.error(error);
    status = status >= 400 && status < 500 ? status : 500;
    message = status === 500 ? 'Something went wrong on the server. Please try again.' : 'The request could not be processed.';
  }

  const body = { error: { message } };
  if (error.fields && Object.keys(error.fields).length) body.error.fields = error.fields;
  res.status(status).json(body);
}
