// Calls a route from docs/api.md and returns its JSON. A failed call throws an
// Error with a message you can show, a status, and fields (messages for single
// inputs, like fields.email).
export async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        // For HT-4, so the server can tell what day it is for the user.
        "Time-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw apiError("Could not reach the server.", 0);
  }

  if (response.status === 204) return null;

  // Not JSON when the server is down: the dev proxy answers with an empty 502.
  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    throw apiError(
      data?.error ?? "Could not reach the server.",
      response.status,
      data?.fields,
    );
  }
  return data;
}

function apiError(message, status, fields = {}) {
  return Object.assign(new Error(message), { status, fields });
}
