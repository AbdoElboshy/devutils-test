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
const { getPrivacyPreferences } = await import("../src/platform/privacy");
const originalFetch = globalThis.fetch, oldSubscribe = platform.auth.subscribe, oldSession = platform.auth.getSession;
const oldSetItem = dom.window.Storage.prototype.setItem;
const listeners = new Set<(user: any) => void>();
(platform.auth as any).subscribe = (listener: (user: any) => void) => { listeners.add(listener); listener({ id: "account-a", email: "a@example.invalid", emailVerified: true }); return () => listeners.delete(listener); };
(platform.auth as any).getSession = async () => null;
const profile = { userId: "account-a", displayName: "Must not be sent", timezone: "UTC", locale: "en", theme: "system" as const, preferences: {} };
let writes: unknown[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
try {
  let failRemote = false;
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) === "/api/auth/csrf") return json({ token: "fixture" });
    writes.push([String(url), JSON.parse(String(init?.body))]);
    return failRemote ? json({ error: "fixture failure" }, 503) : json({ ok: true });
  }) as typeof fetch;
  const settings = render(<PlatformAuthProvider><SettingsSection profile={profile} onNav={() => {}} /></PlatformAuthProvider>);
  fireEvent.change(await settings.findByLabelText("Theme"), { target: { value: "dark" } });
  fireEvent.click(settings.getByLabelText("Remember recent tool IDs"));
  fireEvent.click(settings.getByRole("button", { name: "Save preferences" }));
  await settings.findByText("Appearance and privacy preferences saved.");
  assert.deepEqual(writes, [["/api/account/profile/theme", { theme: "dark", expectedUserId: "account-a" }]]);
  assert.equal(getPrivacyPreferences().recentHistory, false);
  assert.equal(document.documentElement.classList.contains("dark"), true);
  cleanup();

  failRemote = true; writes = [];
  dom.window.Storage.prototype.setItem = function () { throw new Error("storage blocked"); };
  const blocked = render(<PlatformAuthProvider><SettingsSection profile={profile} onNav={() => {}} /></PlatformAuthProvider>);
  fireEvent.click(await blocked.findByRole("button", { name: "Save preferences" }));
  await blocked.findByText(/account theme could not be confirmed/i);
  assert.match(blocked.getByRole("status").textContent!, /tab only/);
  assert.match(blocked.getByRole("status").textContent!, /could not persist the theme/);
  assert.equal(getPrivacyPreferences().recentHistory, false, "Blocked storage still honors the user's privacy choice in this tab");
  assert.deepEqual(writes, [["/api/account/profile/theme", { theme: "system", expectedUserId: "account-a" }]]);
  cleanup();

  dom.window.Storage.prototype.setItem = oldSetItem;
  writes = [];
  let releaseCsrf!: (r: Response) => void;
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) === "/api/auth/csrf") return new Promise<Response>(resolve => { releaseCsrf = resolve; });
    writes.push([String(url), JSON.parse(String(init?.body))]);
    return json({ error: "csrf" }, 403);
  }) as typeof fetch;
  const switched = render(<PlatformAuthProvider><SettingsSection profile={profile} onNav={() => {}} /></PlatformAuthProvider>);
  fireEvent.click(await switched.findByRole("button", { name: "Save preferences" }));
  await waitFor(() => assert.ok(releaseCsrf));
  act(() => { for (const listener of listeners) listener({ id: "account-b", email: "b@example.invalid" }); });
  await act(async () => { releaseCsrf(json({ token: "fixture-next" })); });
  assert.equal(writes.length, 1, "Session switch prevents retry after CSRF refresh");
  assert.equal((switched.getByRole("button", { name: "Save preferences" }) as HTMLButtonElement).disabled, true);
  console.log("Preference feedback and tab-only fallback checks passed with mocked browser/provider.");
} finally {
  cleanup(); dom.window.Storage.prototype.setItem = oldSetItem; globalThis.fetch = originalFetch; (platform.auth as any).subscribe = oldSubscribe; (platform.auth as any).getSession = oldSession; (platform.auth as any).channel?.close();
}
