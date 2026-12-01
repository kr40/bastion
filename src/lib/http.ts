/** Small JSON fetch helpers for client components. */

export function jsonRequest(method: "POST" | "PUT" | "DELETE", url: string, body?: unknown, init?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...init,
    method,
    headers: { "content-type": "application/json", ...init?.headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export const postJson = (url: string, body?: unknown, init?: RequestInit) => jsonRequest("POST", url, body, init);
export const putJson = (url: string, body?: unknown, init?: RequestInit) => jsonRequest("PUT", url, body, init);
export const deleteJson = (url: string, body?: unknown, init?: RequestInit) => jsonRequest("DELETE", url, body, init);

/** Records a completed lesson or chapter on the server (best-effort, never throws). */
export function markLessonDone(lesson: string, chapter: string): Promise<void> {
  return postJson("/api/lessons", { lesson, chapter })
    .then(() => {})
    .catch(() => {});
}
