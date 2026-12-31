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
const { ProfileSection } = await import("../src/pages/account");
const originalFetch = globalThis.fetch, originalSubscribe = platform.auth.subscribe;
let notify!: (user: any) => void;
(platform.auth as any).subscribe = (listener: typeof notify) => { notify = listener; listener({ id: "account-a" }); return () => {}; };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const value = { userId: "account-a", displayName: "Fixture", avatarUrl: "", timezone: "UTC", locale: "en", theme: "system" as const, preferences: {} };
try {
  let releaseCsrf!: (r: Response) => void, writes: string[] = [];
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    if (String(url) === "/api/auth/csrf") return new Promise<Response>(resolve => { releaseCsrf = resolve; });
    writes.push(String(url)); return json({});
  }) as typeof fetch;
  const first = render(<ProfileSection value={value} email="a@example.invalid" emailVerified onSaved={async () => {}} />);
  fireEvent.click(first.getByRole("button", { name: "Save profile" }));
  await waitFor(() => assert.ok(releaseCsrf));
  act(() => notify({ id: "account-b" }));
  await act(async () => { releaseCsrf(json({ token: "fixture" })); });
  await first.findByText(/Your session changed/);
  assert.deepEqual(writes, [], "A changed session while awaiting CSRF must prevent the write");
  assert.equal((first.getByRole("button", { name: "Save profile" }) as HTMLButtonElement).disabled, true);
  cleanup();

  let releaseProfile!: (r: Response) => void;
  writes = [];
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    writes.push(String(url));
    if (String(url) === "/api/account/profile") return new Promise<Response>(resolve => { releaseProfile = resolve; });
    return json({});
  }) as typeof fetch;
  const second = render(<ProfileSection value={value} email="a@example.invalid" emailVerified onSaved={async () => {}} />);
  fireEvent.click(second.getByRole("button", { name: "Save profile" }));
  await waitFor(() => assert.ok(releaseProfile));
  act(() => notify({ id: "account-b" }));
  await act(async () => { releaseProfile(json({})); });
  assert.deepEqual(writes, ["/api/account/profile"], "A dispatched old-account request may finish, but metadata and email must not start");
  cleanup();

  let releaseAvatar!: (r: Response) => void;
  writes = [];
  globalThis.fetch = (async (url: RequestInfo | URL) => { writes.push(String(url)); return new Promise<Response>(resolve => { releaseAvatar = resolve; }); }) as typeof fetch;
  const avatar = render(<ProfileSection value={value} email="a@example.invalid" emailVerified onSaved={async () => {}} />);
  const file = new dom.window.File(["fixture"], "avatar.png", { type: "image/png" });
  fireEvent.change(avatar.container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await waitFor(() => assert.ok(releaseAvatar));
  act(() => notify({ id: "account-b" }));
  await act(async () => { releaseAvatar(json({ avatarUrl: "https://example.invalid/avatar" })); });
  assert.deepEqual(writes, ["/api/account/avatar"], "An avatar response after switching cannot trigger metadata for another account");
  cleanup();

  writes = [];
  globalThis.fetch = (async (url: RequestInfo | URL) => { writes.push(String(url)); return String(url) === "/api/auth/metadata" ? json({ error: "fixture failure" }, 503) : json({}); }) as typeof fetch;
  const third = render(<ProfileSection value={value} email="a@example.invalid" emailVerified onSaved={async () => {}} />);
  fireEvent.click(third.getByRole("button", { name: "Save profile" }));
  await third.findByText(/Profile changes may be partially complete/);
  assert.deepEqual(writes, ["/api/account/profile", "/api/auth/metadata"]);
  console.log("Profile account-switch and partial-result UI checks passed with mocked HTTP; already-dispatched writes and real cross-tab cookies remain unverified.");
} finally {
  cleanup(); globalThis.fetch = originalFetch; (platform.auth as any).subscribe = originalSubscribe;
  (platform.auth as any).channel?.close();
}
