// Keep one non-secret status across client-side navigation even when browser
// storage is blocked. sessionStorage also preserves it across a page reload.
let pendingNotice = "";

export function setAuthNotice(message: string): void {
  pendingNotice = message;
  try { sessionStorage.setItem("du:auth:notice", message); } catch { /* in-memory fallback */ }
}

export function takeAuthNotice(): string {
  let stored = "";
  try { stored = sessionStorage.getItem("du:auth:notice") ?? ""; sessionStorage.removeItem("du:auth:notice"); } catch { /* in-memory fallback */ }
  const message = pendingNotice || stored;
  pendingNotice = "";
  return message;
}
