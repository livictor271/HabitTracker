export function notFound(req, res) {
  res
    .status(404)
    .json({ error: `No route for ${req.method} ${req.originalUrl}` });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const status = err.status ?? 500;
  // Express marks messages that aren't for visitors, like one with a file path.
  const show = err.expose ?? status < 500;
  // MongoDB quotes the whole document in some messages, password hash included.
  if (!show) console.error(err.codeName ? `${err.name}: ${err.codeName}` : err);

  res.status(status).json({
    error: show ? err.message : "Something went wrong on our end.",
  });
}
