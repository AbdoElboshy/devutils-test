import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://devutils.test/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
Object.defineProperty(dom.window, "matchMedia", { value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
(dom.window as any).__DEVUTILS_CONFIG__ = { authMode: "server", accountsEnabled: true };
const { render, fireEvent, waitFor, cleanup, act } = await import("@testing-library/react");
const { platform } = await import("../src/platform/index");
const { PlatformAuthProvider } = await import("../src/platform/auth-context");
const { SettingsSection } = await import("../src/pages/account");
const originalFetch = globalThis.fetch, oldSubscribe = platform.auth.subscribe, oldSession = platform.auth.getSession, oldConfirm = window.confirm;
const userA = { id: "account-a", email: "a@example.invalid", emailVerified: true };
const listeners = new Set<(user: any) => void>();
(platform.auth as any).subscribe = (listener: (user: any) => void) => { listeners.add(listener); listener(userA); return () => listeners.delete(listener); };
(platform.auth as any).getSession = async () => null;
const notify = (user: any) => { for (const listener of listeners) listener(user); };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
try {
  let releaseCsrf!: (r: Response) => void, deletions: any[] = [], destination = "", confirmation = "";
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) === "/api/auth/csrf") return new Promise<Response>(resolve => { releaseCsrf = resolve; });
    deletions.push(JSON.parse(String(init?.body))); return json({ ok: true });
  }) as typeof fetch;
  const view = render(<PlatformAuthProvider><SettingsSection profile={null} onNav={path => { destination = path; }} /></PlatformAuthProvider>);
  const button = await view.findByRole("button", { name: "Delete account permanently" });
  fireEvent.change(view.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  window.confirm = text => { confirmation = text; return false; };
  fireEvent.click(button); assert.match(confirmation, /a@example\.invalid/); assert.equal(deletions.length, 0);
  window.confirm = () => true;
  fireEvent.click(button); fireEvent.click(button);
  await waitFor(() => assert.ok(releaseCsrf));
  act(() => notify({ id: "account-b", email: "b@example.invalid" }));
  await act(async () => { releaseCsrf(json({ token: "fixture" })); });
  assert.equal(deletions.length, 0, "Session change during CSRF prevents deletion dispatch");
  assert.equal(destination, "");
  await view.findByText(/Check the original account before retrying/);
  cleanup();

  let releaseDelete!: (r: Response) => void;
  deletions = [];
  globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => { deletions.push(JSON.parse(String(init?.body))); return new Promise<Response>(resolve => { releaseDelete = resolve; }); }) as typeof fetch;
  const pending = render(<PlatformAuthProvider><SettingsSection profile={null} onNav={path => { destination = path; }} /></PlatformAuthProvider>);
  fireEvent.change(await pending.findByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  const deleteBtn = pending.getByRole("button", { name: "Delete account permanently" });
  fireEvent.click(deleteBtn); fireEvent.click(deleteBtn);
  await waitFor(() => assert.ok(releaseDelete));
  assert.deepEqual(deletions, [{ expectedUserId: "account-a" }]);
  act(() => notify({ id: "account-b", email: "b@example.invalid" }));
  await act(async () => { releaseDelete(json({ ok: true })); });
  assert.equal(destination, "", "Old completion must not navigate the new session");
  cleanup();

  globalThis.fetch = (async () => json({ error: "fixture uncertain" }, 503)) as typeof fetch;
  const failed = render(<PlatformAuthProvider><SettingsSection profile={null} onNav={path => { destination = path; }} /></PlatformAuthProvider>);
  fireEvent.change(await failed.findByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(failed.getByRole("button", { name: "Delete account permanently" }));
  await failed.findByText(/Deletion could not be confirmed/);
  assert.equal(destination, "");
  console.log("Account deletion UI checks passed with mocked sessions, CSRF and HTTP; not real provider testing.");
} finally {
  cleanup(); globalThis.fetch = originalFetch; (platform.auth as any).subscribe = oldSubscribe; (platform.auth as any).getSession = oldSession; window.confirm = oldConfirm; (platform.auth as any).channel?.close();
}
