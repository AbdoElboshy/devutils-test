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
  const { AccountPage, ApiKeysSection, CollectionsSection, ProfileSection, WorkflowsSection, TeamsSection } = await import("../src/pages/account");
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
  const teamFetch = globalThis.fetch;
  const teamWorkflowList = platform.workflows.list;
  let failMembers = true;
  let manager = false;
  let failInvitations = false;
  const fetchedPaths: string[] = [];
  try {
    (platform.workflows as any).list = async () => [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url); fetchedPaths.push(path);
      if (path === "/api/auth/csrf") return new Response(JSON.stringify({ token: "team-fixture-csrf" }), { status: 200 });
      if (path === "/api/account/teams" && init?.method === "POST") return new Response(JSON.stringify({ error: "Team creation could not be confirmed. Team reference: fixture-id. Check your teams and contact support before retrying; an incomplete team may exist." }), { status: 503 });
      if ((path.endsWith("/members") && failMembers) || (path === "/api/account/teams/team-1/invitations" && failInvitations)) return new Response(JSON.stringify({ error: "unavailable" }), { status: 503 });
      const payload: Record<string, unknown> = path === "/api/account/teams" ? { teams: [{ id: "team-1", name: "Example team", role: manager ? "owner" : "member", memberCount: 1 }, ...(manager ? [{ id: "team-2", name: "Operations", role: "member", memberCount: 2 }] : [])] }
        : path === "/api/account/teams/team-1/invitations" ? { invitations: [] }
        : path === "/api/account/invitations" ? { invitations: manager ? [{ id: "invite-1", teamName: "Another team", role: "member" }] : [] }
        : path.endsWith("/workflows") ? { workflows: [] }
        : path.endsWith("/members") ? { members: [] }
        : path.endsWith("/collections") ? { collections: [] } : {};
      return new Response(JSON.stringify(payload), { status: 200 });
    }) as typeof fetch;
    const team = render(<TeamsSection user={{ id: "test-user", planId: "team" } as any} />);
    await team.findByRole("alert");
    assert.match(team.getByRole("alert").textContent!, /could not be loaded/i);
    assert.equal(team.queryByText(/No teams yet/), null);
    assert.equal(team.queryByText("None yet."), null);
    failMembers = false;
    fireEvent.click(team.getByRole("button", { name: "Retry loading teams" }));
    await team.findByText("Example team");
    assert.equal(team.queryByText("Shared collections"), null, "Details are closed until a team is selected");
    fireEvent.click(team.getByRole("button", { name: /Example team.*Open workspace/ }));
    assert.ok(team.getByRole("heading", { name: "Example team" }));
    assert.equal(team.queryByLabelText("Add member email to Example team"), null, "Members cannot see manager actions");
    fireEvent.click(team.getByRole("button", { name: "All teams" }));
    assert.equal(document.activeElement, team.getByRole("button", { name: /Example team.*Open workspace/ }));
    assert.equal(fetchedPaths.includes("/api/account/teams/team-1/invitations"), false, "Members do not request manager-only invitations");
    cleanup();
    manager = true; failInvitations = true;
    const owner = render(<TeamsSection user={{ id: "test-user", planId: "team" } as any} />);
    await owner.findByRole("alert");
    assert.equal(owner.queryByText("No pending invitations."), null, "A failed invitation request must not look empty");
    failInvitations = false;
    fireEvent.click(owner.getByRole("button", { name: "Retry loading teams" }));
    await owner.findByText("Example team");
    assert.ok(owner.getByRole("button", { name: /Operations.*Open workspace/ }));
    assert.ok(owner.getByText(/Acceptance temporarily unavailable/));
    assert.equal(owner.queryByText("Shared collections"), null);
    fireEvent.click(owner.getByRole("button", { name: /Example team.*Open workspace/ }));
    assert.equal(document.activeElement, owner.getByRole("heading", { name: "Example team" }));
    fireEvent.change(owner.getByLabelText("Add member email to Example team"), { target: { value: "test@example.invalid" } });
    fireEvent.click(owner.getByRole("button", { name: "All teams" }));
    assert.equal(document.activeElement, owner.getByRole("button", { name: /Example team.*Open workspace/ }));
    fireEvent.click(owner.getByRole("button", { name: /Operations.*Open workspace/ }));
    assert.equal(owner.queryByLabelText("Add member email to Operations"), null);
    fireEvent.click(owner.getByRole("button", { name: "All teams" }));
    fireEvent.click(owner.getByRole("button", { name: /Example team.*Open workspace/ }));
    assert.equal((owner.getByLabelText("Add member email to Example team") as HTMLInputElement).value, "", "Team-specific draft is cleared when navigating");
    assert.ok(owner.getByText("Ownership transfer temporarily unavailable"));
    assert.match(owner.getByText(/Creating and accepting invitations is temporarily unavailable/).textContent!, /revoked/);
    assert.equal(owner.queryByRole("button", { name: "Accept" }), null);
    assert.equal(owner.queryByRole("button", { name: "Transfer" }), null);
    assert.equal(owner.queryByRole("button", { name: "Invite" }), null);
    fireEvent.click(owner.getByRole("button", { name: "All teams" }));
    fireEvent.change(owner.getByLabelText("New team name"), { target: { value: "Fixture team" } });
    fireEvent.click(owner.getByRole("button", { name: "Create team" }));
    await owner.findByText(/Team creation could not be confirmed/);
    assert.equal((owner.getByLabelText("New team name") as HTMLInputElement).value, "Fixture team");
    cleanup();
    let resolveTeams!: (response: Response) => void;
    globalThis.fetch = (async () => new Promise<Response>(resolve => { resolveTeams = resolve; })) as typeof fetch;
    const pendingTeam = render(<TeamsSection user={{ id: "old-user", planId: "team" } as any} />);
    await pendingTeam.findByRole("status");
    pendingTeam.unmount();
    await act(async () => { resolveTeams(new Response(JSON.stringify({ teams: [] }), { status: 200 })); });
  } finally {
    globalThis.fetch = teamFetch;
    (platform.workflows as any).list = teamWorkflowList;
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
  cleanup();
  const { WorkflowsPage } = await import("../src/pages/workflows");
  const workflowSubscribe = platform.workflows.subscribe;
  const workflowSave = platform.workflows.save;
  const favoriteSubscribe = platform.favorites.subscribe;
  const originalWorkflow = { id: "original", name: "Existing flow", description: "Keep me", steps: [{ id: "s1", operationId: "json.validate", label: "Validate" }], source: "custom", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", version: 1 };
  const writes: any[] = [];
  let failSave = false;
  let finishSave: (() => void) | undefined;
  try {
    (platform.workflows as any).subscribe = (listener: (items: unknown[]) => void) => { listener([originalWorkflow]); return () => {}; };
    (platform.favorites as any).subscribe = (listener: (items: unknown[]) => void) => { listener([]); return () => {}; };
    (platform.workflows as any).save = async (item: unknown) => {
      writes.push(item);
      if (failSave) throw new Error("Storage unavailable");
      await new Promise<void>(resolve => { finishSave = resolve; });
      return item;
    };
    const page = render(<PlatformAuthProvider><WorkflowsPage onNav={() => {}} /></PlatformAuthProvider>);
    fireEvent.click(await page.findByRole("button", { name: "Existing flow" }));
    fireEvent.click(page.getByRole("button", { name: "New" }));
    fireEvent.change(page.getByLabelText("Workflow name"), { target: { value: "Brand new flow" } });
    fireEvent.click(page.getByRole("button", { name: "Save workflow" }));
    assert.equal(writes.length, 1);
    assert.notEqual(writes[0].id, originalWorkflow.id);
    assert.equal(writes[0].name, "Brand new flow");
    assert.equal((page.getByRole("button", { name: "Saving…" }) as HTMLButtonElement).disabled, true);
    await act(async () => finishSave!());
    fireEvent.click(page.getByRole("button", { name: "Existing flow" }));
    fireEvent.click(page.getByRole("button", { name: "Edit" }));
    fireEvent.change(page.getByLabelText("Workflow name"), { target: { value: "Edited flow" } });
    failSave = true;
    fireEvent.click(page.getByRole("button", { name: "Save workflow" }));
    await page.findByText("Storage unavailable");
    assert.equal(writes[1].id, originalWorkflow.id);
    assert.equal((page.getByLabelText("Workflow name") as HTMLInputElement).value, "Edited flow");
  } finally {
    (platform.workflows as any).subscribe = workflowSubscribe;
    (platform.workflows as any).save = workflowSave;
    (platform.favorites as any).subscribe = favoriteSubscribe;
    cleanup();
  }
  const { ApiTestingPage } = await import("../src/pages/api-testing");
  const storageSetItem = dom.window.Storage.prototype.setItem;
  try {
    dom.window.Storage.prototype.setItem = () => { throw new Error("Quota exceeded"); };
    const api = render(<ApiTestingPage onNav={() => {}} />);
    fireEvent.change(api.getByLabelText("URL"), { target: { value: "https://example.invalid" } });
    fireEvent.click(api.getByRole("button", { name: "Save to collection" }));
    assert.ok(api.getByRole("status").textContent?.includes("Could not save request"));
    assert.ok(api.getByText("No saved requests yet."));
    fireEvent.click(api.getByRole("button", { name: "Save environment" }));
    assert.ok(api.getByRole("status").textContent?.includes("Could not save the environment"));
  } finally {
    dom.window.Storage.prototype.setItem = storageSetItem;
    cleanup();
  }
  const { fetchApiResponse } = await import("../src/lib/api-request");
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (_url: unknown, init: RequestInit) => ({
      text: () => new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
    } as Response)) as typeof fetch;
    await assert.rejects(fetchApiResponse("https://example.invalid", {}, 20), (error: unknown) => error instanceof DOMException && error.name === "AbortError");
  } finally { globalThis.fetch = realFetch; }
  const { HttpAuthProvider } = await import("../src/platform/auth");
  const originalFetch = globalThis.fetch;
  let signupResult: unknown = { user: { id: "unverified", email: "unverified@example.invalid", emailVerified: false }, verificationRequired: true };
  const observed: unknown[] = [];
  let httpAuth: InstanceType<typeof HttpAuthProvider> | undefined;
  try {
    globalThis.fetch = (async (url: string | URL | Request) => {
      const path = String(url);
      const body = path === "/api/auth/csrf" ? { token: "fixture-csrf" } : path === "/api/auth/me" ? { user: null } : signupResult;
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    httpAuth = new HttpAuthProvider();
    const unsubscribe = httpAuth.subscribe((user) => observed.push(user));
    await waitFor(() => assert.equal(observed.length, 1));
    const input = { name: "Example", email: "unverified@example.invalid", password: "fixture-only", emailRedirectTo: "https://example.invalid" };
    const pending = await httpAuth.signUp(input);
    assert.equal(pending.verificationRequired, true);
    assert.deepEqual(observed, [null], "An unverified signup must not announce a signed-in session");
    signupResult = { user: null, verificationRequired: true };
    assert.equal((await httpAuth.signUp(input)).user, null, "No placeholder account should be fabricated");
    assert.deepEqual(observed, [null]);
    signupResult = { user: { id: "verified", emailVerified: true }, verificationRequired: false };
    await httpAuth.signUp(input);
    assert.equal((observed[1] as { id: string }).id, "verified");
    unsubscribe();
    let resolveOldMe!: (value: Response) => void;
    globalThis.fetch = (async (url: string | URL | Request) => {
      if (String(url) === "/api/auth/me") return await new Promise<Response>(resolve => { resolveOldMe = resolve; });
      return new Response(JSON.stringify(signupResult), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    const race = new HttpAuthProvider();
    const raceEvents: unknown[] = [];
    const stopRace = race.subscribe(user => raceEvents.push(user));
    await race.signUp(input);
    resolveOldMe(new Response(JSON.stringify({ user: null }), { status: 200 }));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(raceEvents, [{ id: "verified", emailVerified: true }], "An older session lookup must not overwrite a newer sign-in");
    stopRace();
    (race as any).channel?.close();
  } finally {
    globalThis.fetch = originalFetch;
    (httpAuth as any)?.channel?.close();
  }
  const { useAuth } = await import("../src/platform/auth-context");
  const savedGetUser = platform.auth.getUser;
  let notifyAuth!: (user: any) => void;
  let resolveRefresh!: (user: any) => void;
  try {
    (platform.auth as any).subscribe = (listener: typeof notifyAuth) => { notifyAuth = listener; listener(null); return () => {}; };
    (platform.auth as any).getUser = () => new Promise(resolve => { resolveRefresh = resolve; });
    function AuthRaceHarness() {
      const auth = useAuth();
      return <><span>{auth.user?.id ?? "signed out"}</span><button onClick={() => { void auth.refresh(); }}>Refresh session</button></>;
    }
    const view = render(<PlatformAuthProvider><AuthRaceHarness /></PlatformAuthProvider>);
    fireEvent.click(view.getByRole("button", { name: "Refresh session" }));
    act(() => notifyAuth({ id: "new-session" }));
    await act(async () => resolveRefresh(null));
    assert.ok(view.getByText("new-session"), "A stale context refresh must not replace a newer auth event");
  } finally {
    (platform.auth as any).getUser = savedGetUser;
    cleanup();
  }
  const { AuthPage } = await import("../src/pages/auth");
  const enabledBeforeAuthTest = platform.auth.enabled;
  try {
    (platform.auth as any).enabled = true;
    (platform.auth as any).subscribe = (callback: (user: unknown) => void) => {
      callback({ id: "unverified", email: "unverified@example.invalid", emailVerified: false });
      return () => {};
    };
    const verify = render(<PlatformAuthProvider><AuthPage mode="verify" onNav={() => {}} /></PlatformAuthProvider>);
    assert.ok(await verify.findByRole("button", { name: "Resend verification" }));
    assert.equal(verify.queryByText(/Verified as/), null);
  } finally {
    (platform.auth as any).enabled = enabledBeforeAuthTest;
    (platform.auth as any).subscribe = subscribe;
    cleanup();
  }
  const { SettingsSection } = await import("../src/pages/account");
  const previousSession = platform.auth.getSession;
  const previousUpdatePassword = platform.auth.updatePassword;
  const previousSignOut = platform.auth.signOut;
  const previousSubscribeForSettings = platform.auth.subscribe;
  const enabledBeforeSettings = platform.auth.enabled;
  let destination = "";
  try {
    (platform.auth as any).enabled = true;
    (platform.auth as any).subscribe = (listener: (value: unknown) => void) => { listener({ id: "u", email: "u@example.invalid", emailVerified: true }); return () => {}; };
    (platform.auth as any).getSession = async () => null;
    (platform.auth as any).signOut = async () => { throw new Error("Could not confirm sign-out."); };
    (platform.auth as any).updatePassword = async () => ({ allSessionsRevoked: false });
    const settings = render(<PlatformAuthProvider><SettingsSection profile={null} onNav={(path) => { destination = path; }} /></PlatformAuthProvider>);
    fireEvent.click(settings.getByRole("button", { name: "Revoke other sessions" }));
    await settings.findByText("Could not confirm sign-out.");
    fireEvent.change(settings.getByLabelText("New password"), { target: { value: "StrongPassword1!" } });
    fireEvent.change(settings.getByLabelText("Confirm new password"), { target: { value: "StrongPassword1!" } });
    fireEvent.click(settings.getByRole("button", { name: "Update password" }));
    await waitFor(() => assert.equal(destination, "/login"));
    cleanup();
    // sessionStorage is intentionally absent in this jsdom global: the notice
    // must survive navigation in memory, including StrictMode effects.
    const login = render(<React.StrictMode><PlatformAuthProvider><AuthPage mode="login" onNav={() => {}} /></PlatformAuthProvider></React.StrictMode>);
    await login.findByText(/sign-out of other sessions could not be confirmed/);
  } finally {
    (platform.auth as any).enabled = enabledBeforeSettings;
    (platform.auth as any).subscribe = previousSubscribeForSettings;
    (platform.auth as any).getSession = previousSession;
    (platform.auth as any).updatePassword = previousUpdatePassword;
    (platform.auth as any).signOut = previousSignOut;
    cleanup();
  }
  const { LocalMergePanel } = await import("../src/pages/account");
  const oldConfirmMerge = window.confirm;
  const oldSubscribeMerge = platform.auth.subscribe;
  let mergeCalls = 0;
  let finishMerge!: (value: { favorites: number; recentTools: number; workflows: number; presets: number }) => void;
  try {
    (platform.auth as any).subscribe = (listener: (user: unknown) => void) => { listener({ id: "merge-user", email: "merge@example.invalid" }); return () => {}; };
    const service = { preview: async () => ({ favorites: 1, recentTools: 0, workflows: 1, presets: 0 }), merge: (id: string) => { assert.equal(id, "merge-user"); mergeCalls++; return new Promise(resolve => { finishMerge = resolve; }); } };
    window.confirm = () => false;
    const mergeView = render(<PlatformAuthProvider><LocalMergePanel mergeService={service as any} /></PlatformAuthProvider>);
    const button = await mergeView.findByRole("button", { name: "Review and merge into account" });
    fireEvent.click(button); assert.equal(mergeCalls, 0);
    window.confirm = () => true;
    fireEvent.click(button); fireEvent.click(button);
    assert.equal(mergeCalls, 1);
    assert.equal((mergeView.getByRole("button", { name: "Merging…" }) as HTMLButtonElement).disabled, true);
    await act(async () => finishMerge({ favorites: 1, recentTools: 0, workflows: 1, presets: 0 }));
    assert.match(mergeView.getByRole("status").textContent!, /Local data remains/);
  } finally {
    window.confirm = oldConfirmMerge;
    (platform.auth as any).subscribe = oldSubscribeMerge;
    cleanup();
  }
  const { PinnedToolsPanel } = await import("../src/pages/account");
  const originalReorder = platform.pinned.reorder;
  let rejectReorder!: (cause: Error) => void;
  let reorderCalls = 0, refreshCalls = 0;
  try {
    (platform.pinned as any).reorder = () => { reorderCalls++; return new Promise((_resolve, reject) => { rejectReorder = reject; }); };
    const pins = render(<PinnedToolsPanel pinned={[{ toolId: "json", sortOrder: 0 }, { toolId: "regex", sortOrder: 1 }] as any} onNav={() => {}} onReload={async () => { refreshCalls++; }} />);
    const down = pins.getByRole("button", { name: "Move JSON Toolkit down" });
    fireEvent.click(down); fireEvent.click(down);
    assert.equal(reorderCalls, 1);
    assert.equal((down as HTMLButtonElement).disabled, true);
    await act(async () => rejectReorder(new Error("network unavailable")));
    await pins.findByRole("alert");
    assert.match(pins.getByRole("alert").textContent!, /Refresh the list/);
    fireEvent.click(pins.getByRole("button", { name: "Refresh pins" }));
    await waitFor(() => assert.equal(refreshCalls, 1));
  } finally {
    (platform.pinned as any).reorder = originalReorder;
    cleanup();
  }
  const { PresetControl } = await import("../src/components/presets");
  const previousPresetSubscribe = platform.presets.subscribe;
  const previousPresetSave = platform.presets.save;
  try {
    (platform.presets as any).subscribe = (listener: (items: unknown[]) => void) => { listener([]); return () => {}; };
    (platform.presets as any).save = async () => { throw new Error("Account changed during the operation; refresh and check the result."); };
    const presetView = render(<PresetControl toolId="json" config={{}} onApply={() => {}} />);
    fireEvent.change(presetView.getByPlaceholderText("Preset name"), { target: { value: "My preset" } });
    fireEvent.click(presetView.getByRole("button", { name: "Save" }));
    await presetView.findByRole("alert");
    assert.equal((presetView.getByPlaceholderText("Preset name") as HTMLInputElement).value, "My preset");
    assert.match(presetView.getByRole("alert").textContent!, /Account changed/);
  } finally {
    (platform.presets as any).subscribe = previousPresetSubscribe;
    (platform.presets as any).save = previousPresetSave;
    cleanup();
  }
  const { useFavorites } = await import("../src/components/ui");
  const oldToggle = platform.favorites.toggle;
  let saveFailure = "";
  const listenFailure = (event: Event) => { saveFailure = (event as CustomEvent<string>).detail; };
  window.addEventListener("du:save-error", listenFailure);
  try {
    (platform.favorites as any).toggle = async () => { throw new Error("Favorite failed"); };
    function FavoriteHarness() { const favorite = useFavorites(); return <button onClick={() => favorite.toggle("json")}>Favorite</button>; }
    const view = render(<FavoriteHarness />);
    fireEvent.click(view.getByRole("button", { name: "Favorite" }));
    await waitFor(() => assert.equal(saveFailure, "Favorite failed"));
  } finally {
    (platform.favorites as any).toggle = oldToggle;
    window.removeEventListener("du:save-error", listenFailure);
    cleanup();
  }
  console.log("UI interactions passed: auth state, menus, dialogs, account loading, saved-data errors, workflows and API builder.");
} finally {
  (platform.auth as any).subscribe = subscribe;
  cleanup();
  dom.window.close();
}
