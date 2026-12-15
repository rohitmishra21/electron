// Express 4 does not catch rejected promises from async handlers; this passes
// them to the error middleware instead of crashing or hanging the request.
module.exports = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
