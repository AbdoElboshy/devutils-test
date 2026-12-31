import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";

const dom = new JSDOM("<!doctype html><html data-site-theme='aurora'><body><div id='outside'>Outside</div></body></html>", { url: "https://devutils.test/" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Node: dom.window.Node,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  CustomEvent: dom.window.CustomEvent,
  localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
Object.defineProperty(dom.window, "matchMedia", { value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
const { render, fireEvent, waitFor, cleanup, act } = await import("@testing-library/react");
const { platform } = await import("../src/platform/index");
const { PlatformAuthProvider } = await import("../src/platform/auth-context");
const { Header, CommandPalette } = await import("../src/components/chrome");
const { setThemePreference, Tabs, ModalDialog } = await import("../src/components/ui");

const subscribe = platform.auth.subscribe;
(platform.auth as any).subscribe = (callback: (user: unknown) => void) => {
  callback({ id: "test-user", displayName: "Test User", email: "test@example.invalid", emailVerified: true });
  return () => {};
};
try {
  const view = render(<PlatformAuthProvider><Header route="/" onNav={() => {}} onOpenSearch={() => {}} /></PlatformAuthProvider>);
  const button = await view.findByRole("button", { name: /^Account menu/ });
  fireEvent.click(button);
  assert.equal(button.getAttribute("aria-expanded"), "true");
  fireEvent.pointerDown(button);
  assert.equal(button.getAttribute("aria-expanded"), "true");
  fireEvent.pointerDown(document.getElementById("outside")!);
  assert.equal(button.getAttribute("aria-expanded"), "false");
  fireEvent.click(button);
  fireEvent.keyDown(window, { key: "Escape" });
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(document.activeElement, button);
  fireEvent.click(button);
  fireEvent.click(view.getByRole("button", { name: "Dashboard" }));
  assert.equal(button.getAttribute("aria-expanded"), "false");
  fireEvent.click(view.getByRole("button", { name: /Theme:/ }));
  act(() => setThemePreference("dark"));
  await waitFor(() => assert.equal(document.documentElement.classList.contains("dark"), true));
  assert.match(view.getByRole("button", { name: /Theme:/ }).getAttribute("aria-label")!, /Theme: dark/);
  act(() => {
    localStorage.setItem("du:theme", JSON.stringify("light"));
    window.dispatchEvent(new dom.window.StorageEvent("storage", { key: "du:theme" }));
  });
  await waitFor(() => assert.equal(document.documentElement.classList.contains("dark"), false));
  cleanup();
  function PaletteHarness() {
    const [open, setOpen] = React.useState(false);
    return <PlatformAuthProvider><button onClick={() => setOpen(true)}>Open search</button><CommandPalette open={open} onClose={() => setOpen(false)} onNav={() => {}} /></PlatformAuthProvider>;
  }
  const palette = render(<PaletteHarness />);
  const searchTrigger = palette.getByRole("button", { name: "Open search" });
  searchTrigger.focus();
  fireEvent.click(searchTrigger);
  const searchInput = palette.getByRole("combobox");
  assert.equal(document.activeElement, searchInput);
  fireEvent.keyDown(searchInput, { key: "Tab", shiftKey: true });
  assert.equal(document.activeElement, palette.getByRole("button", { name: "Close search" }));
  fireEvent.keyDown(document.activeElement!, { key: "Tab" });
  assert.equal(document.activeElement, searchInput);
  fireEvent.keyDown(searchInput, { key: "Escape" });
  assert.equal(palette.queryByRole("dialog"), null);
  assert.equal(document.activeElement, searchTrigger);
  cleanup();
  function TabHarness() {
    const [active, setActive] = React.useState("one");
    return <Tabs tabs={[{ id: "one", label: "One" }, { id: "two", label: "Two" }, { id: "three", label: "Three" }]} active={active} onChange={setActive} />;
  }
  const tabView = render(<TabHarness />);
  const firstTab = tabView.getByRole("tab", { name: "One" });
  firstTab.focus();
  fireEvent.keyDown(firstTab, { key: "ArrowRight" });
  assert.equal(document.activeElement, tabView.getByRole("tab", { name: "Two" }));
  assert.equal(document.activeElement?.getAttribute("aria-selected"), "true");
  fireEvent.keyDown(document.activeElement!, { key: "End" });
  assert.equal(document.activeElement, tabView.getByRole("tab", { name: "Three" }));
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  assert.equal(document.activeElement, firstTab);
  cleanup();
  function ModalHarness() {
    const [open, setOpen] = React.useState(false);
    return <><button onClick={() => setOpen(true)}>Open confirmation</button>{open && <ModalDialog label="Confirmation" onClose={() => setOpen(false)}><input aria-label="Type confirmation" /><button data-dialog-initial onClick={() => setOpen(false)}>Cancel</button></ModalDialog>}</>;
  }
  const modal = render(<ModalHarness />);
  const modalTrigger = modal.getByRole("button", { name: "Open confirmation" });
  modalTrigger.focus();
  fireEvent.click(modalTrigger);
  const cancel = modal.getByRole("button", { name: "Cancel" });
  assert.equal(document.activeElement, cancel);
  fireEvent.keyDown(cancel, { key: "Tab" });
  assert.equal(document.activeElement, modal.getByRole("textbox", { name: "Type confirmation" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  assert.equal(modal.queryByRole("dialog"), null);
  assert.equal(document.activeElement, modalTrigger);
  cleanup();
  const { AccountPage, ApiKeysSection, CollectionsSection, ProfileSection, WorkflowsSection } = await import("../src/pages/account");
  const originalItems = platform.collections.items;
  let calls = 0;
  (platform.collections as any).items = async () => {
    calls++;
    if (calls === 1) throw new Error("Network unavailable");
    return [];
  };
  try {
    const collections = render(<CollectionsSection collections={[{ id: "collection-1", name: "Example", description: "", updatedAt: "2026-01-01T00:00:00Z" } as any]} onReload={async () => {}} onNav={() => {}} />);
    assert.ok(collections.getByLabelText("Collection name"));
    assert.ok(collections.getByLabelText("Description (optional)"));
    fireEvent.click(collections.getByRole("button", { name: "Show items" }));
    await collections.findByText(/Could not load items: Network unavailable/);
    assert.equal(collections.queryByText("No items yet."), null);
    fireEvent.click(collections.getByRole("button", { name: "Retry" }));
    await collections.findByText("No items yet.");
    assert.equal(calls, 2);
    fireEvent.change(collections.getByLabelText("Find a tool"), { target: { value: "nonexistent-tool-abcdef" } });
    assert.ok(collections.getByRole("option", { name: "No matching tools" }));
  } finally {
    (platform.collections as any).items = originalItems;
  }
  cleanup();
  const profile = render(<ProfileSection value={{ userId: "test-user", theme: "system" } as any} email="test@example.invalid" emailVerified={true} onSaved={async () => {}} />);
  const input = profile.container.querySelector('input[type="file"]')!;
  const oversized = new dom.window.File(["x"], "large.png", { type: "image/png" });
  Object.defineProperty(oversized, "size", { value: 6 * 1024 * 1024 });
  fireEvent.change(input, { target: { files: [oversized] } });
  await profile.findByText(/5 MB or smaller/);
  assert.equal((profile.getByRole("button", { name: /Upload photo/ }) as HTMLButtonElement).disabled, false);
  cleanup();
  const originalEnabled = platform.auth.enabled;
  const repos = [platform.favorites, platform.workflows, platform.presets, platform.recentTools, platform.pinned, platform.collections];
  const originalLists = repos.map(repo => repo.list);
  let collectionRequests = 0;
  try {
    (platform.auth as any).enabled = true;
    for (const repo of repos) (repo as any).list = async () => [];
    (platform.collections as any).list = async () => {
      collectionRequests++;
      if (collectionRequests === 1) throw new Error("unavailable");
      return [];
    };
    const nav = () => {};
    const account = render(<PlatformAuthProvider><AccountPage section="favorites" onNav={nav} /></PlatformAuthProvider>);
    await account.findByText(/Favorite a public tool/);
    assert.equal(account.queryByText("This section is temporarily unavailable"), null);
    account.rerender(<PlatformAuthProvider><AccountPage section="collections" onNav={nav} /></PlatformAuthProvider>);
    await account.findByText("This section is temporarily unavailable");
    assert.equal(account.queryByText(/No collections yet/), null);
    fireEvent.click(account.getByRole("button", { name: "Retry" }));
    await account.findByText(/No collections yet/);
    cleanup();
    let resolveWorkflows!: (value: unknown[]) => void;
    (platform.workflows as any).list = () => new Promise(resolve => { resolveWorkflows = resolve; });
    const slowAccount = render(<PlatformAuthProvider><AccountPage section="favorites" onNav={nav} /></PlatformAuthProvider>);
    await slowAccount.findByText(/Favorite a public tool/);
    slowAccount.rerender(<PlatformAuthProvider><AccountPage section="workflows" onNav={nav} /></PlatformAuthProvider>);
    assert.ok(slowAccount.getByText("Loading account data…"));
    await act(async () => { resolveWorkflows([]); });
    await slowAccount.findByText(/Save a workflow from the workflow library/);
  } finally {
    (platform.auth as any).enabled = originalEnabled;
    repos.forEach((repo, index) => { (repo as any).list = originalLists[index]; });
  }
  cleanup();
  let keyCreations = 0;
  const fakeRepository = {
    create: async () => { keyCreations++; return { secret: "test-only-secret" }; },
    revoke: async () => {},
  };
  const keysView = render(<ApiKeysSection userId="test-user" keys={[]} repository={fakeRepository as any} onChanged={async () => { throw new Error("list unavailable"); }} />);
  fireEvent.change(keysView.getByLabelText("Name"), { target: { value: "test key" } });
  fireEvent.click(keysView.getByRole("button", { name: "Create key" }));
  await keysView.findByText("test-only-secret");
  await keysView.findByText(/Key created, but the list could not refresh/);
  assert.equal((keysView.getByRole("button", { name: "Create key" }) as HTMLButtonElement).disabled, true);
  assert.equal(keyCreations, 1);
  fireEvent.click(keysView.getByRole("button", { name: "Copy" }));
  await keysView.findByText(/Could not copy automatically/);
  assert.ok(keysView.getByText("test-only-secret"));
  cleanup();
  const originalRemove = platform.workflows.remove;
  const originalConfirm = window.confirm;
  let deleteCalls = 0;
  try {
    (platform.workflows as any).remove = async () => { deleteCalls++; throw new Error("Delete failed"); };
    window.confirm = () => false;
    const workflowList = render(<WorkflowsSection workflows={[{ id: "one", name: "Important workflow", steps: [], updatedAt: "2026-01-01T00:00:00Z" } as any]} onNav={() => {}} onChanged={async () => {}} />);
    fireEvent.click(workflowList.getByRole("button", { name: "Delete Important workflow" }));
    assert.equal(deleteCalls, 0);
    window.confirm = () => true;
    fireEvent.click(workflowList.getByRole("button", { name: "Delete Important workflow" }));
    await workflowList.findByText("Delete failed");
    assert.equal(deleteCalls, 1);
    assert.ok(workflowList.getByText("Important workflow"));
  } finally {
    (platform.workflows as any).remove = originalRemove;
    window.confirm = originalConfirm;
  }
  console.log("UI interactions passed: menus, dialogs, tabs, account loading, API-key feedback and deletion safeguards.");
} finally {
  (platform.auth as any).subscribe = subscribe;
  cleanup();
  dom.window.close();
}
