import { useCallback, useEffect, useState, type ReactNode, useRef } from "react";
import { AlertTriangle, Bookmark, Download, FolderOpen, Gauge, KeyRound, LogOut, Pin, Settings, Shield, Star, Trash2, Upload, UserRound, Users, Workflow as WorkflowIcon , Loader2, Camera, ArrowLeft, ArrowUpRight, Layers3} from "lucide-react";
import { platform, type ApiKeyMetadata, type AuditLog, type Collection, type CollectionItem, type Favorite, type PinnedTool, type Profile, type SavedPreset, type SavedWorkflow, type UsageSummary, type User } from "../platform";
import { useAuth } from "../platform/auth-context";
import { setAuthNotice } from "../platform/auth-notice";
import { TOOL_MAP, type Tool } from "../lib/registry";
import { WORKFLOW_TEMPLATES } from "../data/workflows";
import { INTEGRATIONS } from "../data/integrations";
import { Btn, Check, ErrorCallout, Field, Panel, Select, Stat, TextInput, setThemePreference, reportSaveError } from "../components/ui";
import { AccountUnavailable } from "./auth";
import { cn } from "../utils/cn";
import { getPrivacyPreferences, setPrivacyPreferences } from "../platform/privacy";
import { apiFetch } from "../platform/http";
import { importAccountExport, parseAccountExport } from "../platform/account-portability";
import { copyTeamWorkflow } from "../platform/team-workflow-copy";

export type AccountSection = "dashboard" | "profile" | "favorites" | "workflows" | "presets" | "api-keys" | "usage" | "billing" | "security" | "settings" | "collections" | "teams";

const sections: { id: AccountSection; label: string; icon: typeof Gauge }[] = [
  { id: "dashboard", label: "Dashboard", icon: Gauge }, { id: "profile", label: "Profile", icon: UserRound },
  { id: "favorites", label: "Favorites", icon: Star }, { id: "workflows", label: "Workflows", icon: WorkflowIcon },
  { id: "presets", label: "Presets", icon: Bookmark },
  { id: "api-keys", label: "API keys", icon: KeyRound },
  { id: "usage", label: "Usage", icon: Gauge },
  { id: "security", label: "Security", icon: AlertTriangle }, { id: "collections", label: "Collections", icon: FolderOpen }, { id: "teams", label: "Teams", icon: Users }, { id: "settings", label: "Settings", icon: Settings },
];

type AccountResource = "favorites" | "workflows" | "presets" | "recent" | "profile" | "usage" | "audit" | "keys" | "pinned" | "collections";
const allResources: AccountResource[] = ["favorites", "workflows", "presets", "recent", "profile", "usage", "audit", "keys", "pinned", "collections"];
type ResourceStatus = "loading" | "ready" | "error";
const initialResourceStatus = (): Record<AccountResource, ResourceStatus> => Object.fromEntries(allResources.map(resource => [resource, "loading"])) as Record<AccountResource, ResourceStatus>;
const sectionResources: Record<AccountSection, AccountResource[]> = {
  dashboard: ["favorites", "workflows", "presets", "recent", "profile", "usage", "audit", "pinned"],
  profile: ["profile"], favorites: ["favorites"], workflows: ["workflows"], presets: ["presets"],
  "api-keys": ["keys"], usage: ["usage"], collections: ["collections"],
  settings: ["profile"], security: ["profile"], billing: [], teams: [],
};

const emptyUsage = (): UsageSummary => ({ toolRuns: 0, workflowRuns: 0, apiRequests: 0, integrationCalls: 0, periodStart: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString() });

export function AccountPage({ section, onNav }: { section: AccountSection; onNav: (route: string) => void }) {
  const auth = useAuth();
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [workflows, setWorkflows] = useState<SavedWorkflow[]>([]);
  const [presets, setPresets] = useState<SavedPreset[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [usage, setUsage] = useState<UsageSummary>(emptyUsage);
  const [audit, setAudit] = useState<AuditLog[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [keys, setKeys] = useState<ApiKeyMetadata[]>([]);
  const [pinned, setPinned] = useState<PinnedTool[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [resourceStatus, setResourceStatus] = useState(initialResourceStatus);
  const loadGeneration = useRef(0);

  const load = useCallback(async () => {
    const user = auth.user;
    if (!user) return;
    const generation = ++loadGeneration.current;
    setLoadedFor(user.id);
    setResourceStatus(initialResourceStatus());
    const run = async <T,>(name: AccountResource, request: () => Promise<T> | T, apply: (value: T) => void) => {
      try {
        const value = await request();
        if (loadGeneration.current !== generation) return;
        apply(value);
        setResourceStatus(current => ({ ...current, [name]: "ready" }));
      } catch {
        if (loadGeneration.current === generation) setResourceStatus(current => ({ ...current, [name]: "error" }));
      }
    };
    await Promise.all([
      run("favorites", () => platform.favorites.list(), setFavorites),
      run("workflows", () => platform.workflows.list(), setWorkflows),
      run("presets", () => platform.presets.list(), setPresets),
      run("recent", () => platform.recentTools.list(), rows => setRecent(rows.map(item => item.toolId))),
      run("profile", () => platform.profile?.get() ?? null, value => setProfile(value ?? { userId: user.id, displayName: user.displayName ?? "", avatarUrl: user.avatarUrl ?? "", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: navigator.language, theme: "system", preferences: {} })),
      run("usage", () => platform.usage?.summary() ?? emptyUsage(), setUsage),
      run("audit", () => platform.audit?.list() ?? [], setAudit),
      run("keys", () => platform.apiKeys?.list() ?? [], setKeys),
      run("pinned", () => platform.pinned.list(), setPinned),
      run("collections", () => platform.collections.list(), setCollections),
    ]);
  // Depend on stable identity, not the user object instance.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.user?.id]);

  useEffect(() => { void load(); return () => { loadGeneration.current++; }; }, [load]);

  const refreshKeys = useCallback(async () => {
    if (!auth.user) return;
    const generation = loadGeneration.current;
    const result = await (platform.apiKeys?.list() ?? []);
    if (generation === loadGeneration.current) setKeys(result);
  }, [auth.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

if (!auth.enabled) return <AccountUnavailable onNav={onNav} />;
  if (auth.loading) return <div className="mx-auto max-w-6xl px-4 py-20 text-center text-sm text-zinc-500">Checking your session…</div>;
  if (!auth.user) return <ProtectedAccountEmpty onNav={onNav} />;
  const unavailable = sectionResources[section].filter(resource => resourceStatus[resource] === "error");
  const pending = sectionResources[section].some(resource => resourceStatus[resource] === "loading");

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-7 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[12px] font-bold uppercase tracking-wide text-emerald-600">Account</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight">{sections.find((item) => item.id === section)?.label ?? section.replace(/-/g, " ")}</h1></div>
        <div className="flex items-center gap-2"><span className="hidden text-right sm:block"><span className="block text-[12.5px] font-semibold">{auth.user.displayName || auth.user.email}</span></span><Btn variant="ghost" onClick={() => { void auth.signOut().then(() => onNav("/")).catch(reportSaveError); }}><LogOut size={14} /> Sign out</Btn></div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[190px_1fr]">
        <nav className="flex gap-1 overflow-x-auto pb-1 lg:block lg:space-y-1" aria-label="Account navigation">
          {sections.map((item) => <button key={item.id} type="button" aria-current={section === item.id ? "page" : undefined} onClick={() => onNav(item.id === "dashboard" ? "/account" : `/account/${item.id}`)} className={cn("flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium transition lg:w-full", section === item.id ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900")}><item.icon size={14} />{item.label}</button>)}
        </nav>
        <div className="min-w-0">
          {!auth.user.emailVerified && <UnverifiedBanner email={auth.user.email ?? ""} />}
          {loadedFor !== auth.user.id || pending ? <Panel className="p-6 text-sm text-zinc-500">Loading account data…</Panel> : unavailable.length > 0 ? (
            <Panel className="space-y-3 p-5" >
              <ErrorCallout title="This section is temporarily unavailable" message={`Could not load: ${unavailable.join(", ")}.`} hint="Check your connection and retry. Other account sections may still work." />
              <Btn onClick={() => { void load(); }}>Retry</Btn>
            </Panel>
          ) : (
            <>
              {section === "dashboard" && <><DashboardSection name={profile?.displayName || auth.user.displayName || auth.user.email || "developer"} favorites={favorites} workflows={workflows} presets={presets} recent={recent} pinned={pinned} usage={usage} user={auth.user} audit={audit} onNav={onNav} onReload={load} /><DashboardCharts favorites={favorites} usage={usage} onNav={onNav} /></>}
              {section === "profile" && profile && <ProfileSection key={auth.user.id} value={profile} email={auth.user.email ?? ""} emailVerified={auth.user.emailVerified} onSaved={load} />}
              {section === "favorites" && <FavoritesSection favorites={favorites} onNav={onNav} onChanged={load} />}
              {section === "workflows" && <WorkflowsSection workflows={workflows} onNav={onNav} onChanged={load} />}
              {section === "presets" && <PresetsSection presets={presets} onChanged={load} />}
              {section === "collections" && <CollectionsSection collections={collections} onReload={load} onNav={onNav} />}
              {section === "api-keys" && <ApiKeysSection userId={auth.user.id} keys={keys} onChanged={refreshKeys} />}
              {section === "usage" && <UsageSection usage={usage} user={auth.user} />}
              {section === "billing" && <BillingSection />}
              {section === "teams" && <TeamsSection key={auth.user.id} user={auth.user} />}
              {(section === "security" || section === "settings") && <SettingsSection key={auth.user.id} profile={profile} onNav={onNav} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ProtectedAccountEmpty({ onNav }: { onNav: (route: string) => void }) {
  return <div className="mx-auto w-full max-w-lg px-4 py-20 text-center"><Shield size={28} className="mx-auto text-zinc-400" /><h1 className="mt-3 text-2xl font-extrabold">Sign in required</h1><p className="mt-2 text-sm text-zinc-500">This route contains private account data. Public tools remain available without signing in.</p><div className="mt-5 flex justify-center gap-2"><Btn variant="primary" onClick={() => onNav("/login")}>Sign in</Btn><Btn onClick={() => onNav("/tools")}>Public tools</Btn></div></div>;
}

function DashboardSection({ name, favorites, workflows, presets, recent, pinned, usage, user, audit, onNav, onReload }: { name: string; favorites: Favorite[]; workflows: SavedWorkflow[]; presets: SavedPreset[]; recent: string[]; pinned: PinnedTool[]; usage: UsageSummary; user: User; audit: AuditLog[]; onNav: (route: string) => void; onReload: () => Promise<void> }) {
  return <div><h2 className="text-xl font-extrabold">Welcome back, {name}</h2><p className="mt-1 text-[13px] text-zinc-500">Real account activity for the current month. No tool inputs are tracked.</p>
    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Favorites" value={String(favorites.length)} /><Stat label="Workflows" value={String(workflows.length)} /><Stat label="Presets" value={String(presets.length)} /><Stat label="API requests" value={`${usage.apiRequests.toLocaleString()} / ${platform.capabilities.getLimit(user, "api_requests_per_month") ?? "∞"}`} /></div>
    <PinnedToolsPanel pinned={pinned} onNav={onNav} onReload={onReload} />
    <div className="mt-5 grid gap-4 md:grid-cols-2">
      <AccountBlock title="Recent tools" empty="Use a tool and it will appear here. No pasted content is saved.">{recent.map((id) => TOOL_MAP[id]).filter(Boolean).slice(0, 7).map((tool) => <button key={tool.id} type="button" onClick={() => onNav(tool.route)} className="flex w-full items-center justify-between border-b border-zinc-100 py-2 text-left text-[13px] font-medium last:border-0 dark:border-zinc-800"><span>{tool.name}</span><span className="text-zinc-400">Open →</span></button>)}</AccountBlock>
      <AccountBlock title="Account activity" empty="No account changes have been recorded yet.">{audit.map((item) => <div key={item.id} className="flex items-center justify-between gap-2 border-b border-zinc-100 py-2 text-[12.5px] last:border-0 dark:border-zinc-800"><span className="capitalize">{item.action.replace(/_/g, " ")}</span><time className="font-mono text-[10.5px] text-zinc-400">{new Date(item.createdAt).toLocaleString()}</time></div>)}</AccountBlock>
    </div>
    {platform.merge && <LocalMergePanel />}
  </div>;
}

export function PinnedToolsPanel({ pinned, onNav, onReload }: { pinned: PinnedTool[]; onNav: (route: string) => void; onReload: () => Promise<void> }) {
  const [toolId, setToolId] = useState("");
  const [message, setMessage] = useState("");
  const [moving, setMoving] = useState(false);
  const movingRef = useRef(false);
  const entries: Array<{ tool: Tool; sortOrder: number }> = [];
  pinned.forEach((item) => { const tool = TOOL_MAP[item.toolId]; if (tool) entries.push({ tool, sortOrder: item.sortOrder }); });
  entries.sort((a, b) => a.sortOrder - b.sortOrder);
  const ids = entries.map((entry) => entry.tool.id);
  const move = async (index: number, delta: number) => {
    const target = index + delta;
    if (movingRef.current || target < 0 || target >= ids.length) return;
    const next = ids.slice();
    [next[index], next[target]] = [next[target], next[index]];
    movingRef.current = true; setMoving(true);
    try { await platform.pinned.reorder(next); await onReload(); setMessage(""); }
    catch { setMessage("Could not confirm the new order. Refresh the list before trying again."); }
    finally { movingRef.current = false; setMoving(false); }
  };
  const pin = async () => {
    if (!toolId) { setMessage("Choose a tool to pin."); return; }
    try { await platform.pinned.pin(toolId); setToolId(""); setMessage(""); await onReload(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not pin the tool."); }
  };
  const unpin = async (id: string) => {
    try { await platform.pinned.unpin(id); await onReload(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not unpin the tool."); }
  };
  return (
    <Panel className="p-4">
      <h3 className="text-[13px] font-bold">Pinned tools</h3>
      <div className="mt-2">
        {entries.length === 0 && <p className="rounded-lg border border-dashed border-zinc-300 p-4 text-center text-[12.5px] text-zinc-500 dark:border-zinc-700">No pinned tools yet. Pin your most-used tools below to keep them one click away.</p>}
        {entries.map((entry, index) => (
          <div key={entry.tool.id} className="flex items-center justify-between gap-2 border-b border-zinc-100 py-2 text-[13px] font-medium last:border-0 dark:border-zinc-800">
            <button type="button" onClick={() => onNav(entry.tool.route)} className="text-left hover:text-emerald-700 dark:hover:text-emerald-300">{entry.tool.name}</button>
            <span className="flex items-center gap-1">
              <button type="button" aria-label={"Move " + entry.tool.name + " up"} disabled={moving || index === 0} onClick={() => { void move(index, -1); }} className="rounded-md px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-900">&uarr;</button>
              <button type="button" aria-label={"Move " + entry.tool.name + " down"} disabled={moving || index === entries.length - 1} onClick={() => { void move(index, 1); }} className="rounded-md px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-900">&darr;</button>
              <button type="button" aria-label={"Unpin " + entry.tool.name} disabled={moving} onClick={() => { void unpin(entry.tool.id); }} className="rounded-md px-1.5 py-0.5 text-zinc-400 hover:text-red-600">&#10005;</button>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
        <Select aria-label="Choose a tool to add" value={toolId} onChange={(event) => setToolId(event.target.value)}>
          <option value="">Choose a tool&hellip;</option>
          {Object.values(TOOL_MAP).map((tool) => <option key={tool.id} value={tool.id}>{tool.name}</option>)}
        </Select>
        <Btn onClick={() => { void pin(); }} disabled={moving || !toolId}><Pin size={13} /> Pin tool</Btn>
      </div>
      {message && <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-red-600 dark:text-red-300"><span>{message}</span><button type="button" className="font-semibold underline" onClick={() => { void onReload().then(() => setMessage("")).catch(() => setMessage("Could not refresh pins. Try again.")); }}>Refresh pins</button></div>}
    </Panel>
  );
}

export function CollectionsSection({ collections, onReload, onNav }: { collections: Collection[]; onReload: () => Promise<void>; onNav: (route: string) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [toolId, setToolId] = useState("");
  const [toolSearch, setToolSearch] = useState("");
  const matchingTools = Object.values(TOOL_MAP).filter(tool => tool.name.toLowerCase().includes(toolSearch.trim().toLowerCase()));
  const [itemLoading, setItemLoading] = useState(false);
  const [itemError, setItemError] = useState("");
  const [itemReload, setItemReload] = useState(0);
  const [messageIsError, setMessageIsError] = useState(false);

  useEffect(() => {
    let active = true;
    setItems([]);
    setItemError("");
    if (!openId) { setItemLoading(false); return () => { active = false; }; }
    setItemLoading(true);
    void platform.collections.items(openId)
      .then(result => { if (active) setItems(result); })
      .catch(error => { if (active) setItemError(error instanceof Error ? error.message : "Could not load collection items."); })
      .finally(() => { if (active) setItemLoading(false); });
    return () => { active = false; };
  }, [openId, itemReload]);

const create = async () => {
    if (!name.trim()) { setMessageIsError(true); setMessage("Collection name is required."); return; }
    try { await platform.collections.create({ name: name.trim(), description: description.trim() }); setName(""); setDescription(""); setMessageIsError(false); setMessage("Collection created."); await onReload(); }
    catch (error) { setMessageIsError(true); setMessage(error instanceof Error ? error.message : "Could not create the collection."); }
  };
  const remove = async (id: string) => {
    if (!window.confirm("Delete this collection and its items?")) return;
    try { await platform.collections.remove(id); if (openId === id) setOpenId(null); setMessageIsError(false); setMessage("Collection deleted."); await onReload(); }
    catch (error) { setMessageIsError(true); setMessage(error instanceof Error ? error.message : "Could not delete the collection."); }
  };
  const addItem = async () => {
    if (!openId || !toolId) { setMessageIsError(true); setMessage("Pick a tool to add."); return; }
    try { await platform.collections.addItem(openId, "tool", toolId); setItemReload(value => value + 1); setToolId(""); setMessageIsError(false); setMessage("Tool added."); }
    catch (error) { setMessageIsError(true); setMessage(error instanceof Error ? error.message : "Could not add the tool."); }
  };
  const removeItem = async (targetId: string) => {
    if (!openId) return;
    try { await platform.collections.removeItem(openId, targetId); setItemReload(value => value + 1); }
    catch (error) { setMessageIsError(true); setMessage(error instanceof Error ? error.message : "Could not remove the item."); }
  };

return <div className="space-y-4">
    <Panel className="p-5"><h2 className="text-[14px] font-extrabold">New collection</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Field label="Collection name"><TextInput value={name} onChange={(event) => setName(event.target.value)} placeholder="Required, unique" /></Field>
        <Field label="Description (optional)"><TextInput value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
      </div>
      <Btn className="mt-2" onClick={() => { void create(); }}>Create collection</Btn>
      {message && <p role={messageIsError ? "alert" : "status"} className={cn("mt-3 text-[12.5px]", messageIsError ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300")}>{message}</p>}
    </Panel>
    {collections.length === 0 && <Panel className="p-6 text-center text-[13px] text-zinc-500">No collections yet. Group your favorite tools into named collections above.</Panel>}
    {collections.map((collection) => (
      <Panel key={collection.id} className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <button type="button" onClick={() => setOpenId(openId === collection.id ? null : collection.id)} className="text-left text-[14px] font-bold hover:text-emerald-700 dark:hover:text-emerald-300">{collection.name}</button>
            {collection.description && <p className="mt-0.5 text-[12.5px] text-zinc-500">{collection.description}</p>}
            <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">Updated {new Date(collection.updatedAt).toLocaleDateString()}</p>
          </div>
          <div className="flex items-center gap-2">
            <Btn variant="ghost" onClick={() => setOpenId(openId === collection.id ? null : collection.id)}>{openId === collection.id ? "Hide items" : "Show items"}</Btn>
            <Btn variant="danger" onClick={() => { void remove(collection.id); }}><Trash2 size={13} /> Delete</Btn>
          </div>
        </div>
        {openId === collection.id && (
          <div className="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <div className="space-y-1">
              {itemLoading && <p role="status" className="text-[12.5px] text-zinc-500">Loading items…</p>}
              {itemError && <div role="alert" className="text-[12.5px] text-red-700 dark:text-red-300"><p>Could not load items: {itemError}</p><button type="button" className="mt-1 underline" onClick={() => setItemReload(value => value + 1)}>Retry</button></div>}
              {!itemLoading && !itemError && items.length === 0 && <p className="text-[12.5px] text-zinc-500">No items yet.</p>}
              {items.map((item) => {
                const tool = TOOL_MAP[item.targetId];
                return <div key={item.targetId} className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="min-w-0 break-words font-medium">{tool && item.kind === "tool" ? <button type="button" className="text-left hover:underline" onClick={() => onNav(tool.route)}>{tool.name}</button> : item.targetId}<span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-[10.5px] uppercase text-zinc-400 dark:bg-zinc-800">{item.kind}</span></span>
                  <button type="button" onClick={() => { void removeItem(item.targetId); }} className="text-zinc-400 hover:text-red-600">Remove</button>
                </div>;
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Field label="Find a tool" className="w-full">
                <TextInput value={toolSearch} onChange={(event) => { setToolSearch(event.target.value); setToolId(""); }} placeholder="Search tools by name" />
              </Field>
              <Field label="Choose a tool" className="w-full">
                <Select value={toolId} onChange={(event) => setToolId(event.target.value)}>
                  <option value="">{matchingTools.length ? "Select a tool…" : "No matching tools"}</option>
                  {matchingTools.map((tool) => <option key={tool.id} value={tool.id}>{tool.name}</option>)}
                </Select>
              </Field>
              <Btn onClick={() => { void addItem(); }} disabled={!toolId}>Add to collection</Btn>
            </div>
          </div>
        )}
      </Panel>
    ))}
  </div>;
}

function UnverifiedBanner({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const resend = async () => {
    setState("busy");
    try { await platform.auth.resendVerification(email, ""); setState("sent"); }
    catch { setState("error"); }
  };
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-900 dark:bg-amber-950/30">
      <AlertTriangle size={17} className="shrink-0 text-amber-600 dark:text-amber-400" />
      <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-amber-900 dark:text-amber-200">
        <strong className="font-bold">Email not verified.</strong>{" "}
        {state === "sent" ? "A new verification email is on its way. Check your inbox and spam folder." : "Some account features stay limited until you confirm your address."}
      </p>
      {state !== "sent" && <Btn onClick={() => { void resend(); }} disabled={state === "busy"}>{state === "busy" ? "Sending…" : "Resend email"}</Btn>}
      {state === "error" && <span className="w-full text-[12px] text-red-600">Could not send. Try again shortly.</span>}
    </div>
  );
}

function AccountBlock({ title, empty, children }: { title: string; empty: string; children: ReactNode }) {
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return <Panel className="p-4"><h3 className="text-[13px] font-bold">{title}</h3><div className="mt-2">{hasChildren ? children : <p className="rounded-lg border border-dashed border-zinc-300 p-4 text-center text-[12.5px] text-zinc-500 dark:border-zinc-700">{empty}</p>}</div></Panel>;
}

export function LocalMergePanel({ mergeService = platform.merge }: { mergeService?: typeof platform.merge }) {
  const auth = useAuth();
  const [preview, setPreview] = useState<{ favorites: number; recentTools: number; workflows: number; presets: number } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => {
    let active = true;
    void mergeService?.preview().then((value) => { if (active) setPreview(value); }).catch(() => { if (active) setMessage("Could not inspect local data."); });
    return () => { active = false; };
  }, [mergeService]);
  if (!preview && !message) return null;
  if (preview && preview.favorites + preview.recentTools + preview.workflows + preview.presets === 0 && !message) return null;
  const merge = async () => {
    if (!auth.user || !mergeService || busyRef.current) return;
    if (!window.confirm(`Copy local data into ${auth.user.email || "the current account"}? Workflows and presets become new copies, recent timestamps may change, and this process cannot automatically roll back if it stops.`)) return;
    busyRef.current = true; setBusy(true); setMessage("");
    try {
      const count = await mergeService.merge(auth.user.id);
      setMessage(`Processed ${count.favorites} favorites, ${count.recentTools} recent tools, ${count.workflows} workflow copies and ${count.presets} preset copies. Refresh the dashboard to see changes. Local data remains on this device.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Merge could not be confirmed; inspect the account before retrying."); }
    finally { busyRef.current = false; setBusy(false); }
  };
  return <Panel className="mt-4 p-4"><h3 className="text-[13px] font-bold">Local data found on this device</h3>{preview && <p className="mt-1 text-[12.5px] text-zinc-500">{preview.favorites} favorites · {preview.recentTools} recent tools · {preview.workflows} workflows · {preview.presets} presets. Workflows and presets are copied with new IDs; repeated merges can create additional copies. Recent tool timestamps can change.</p>}<Btn className="mt-3" disabled={!preview || busy} onClick={() => { void merge(); }}>{busy ? "Merging…" : "Review and merge into account"}</Btn>{message && <p role="status" className="mt-2 text-[12px] text-zinc-700 dark:text-zinc-300">{message}</p>}</Panel>;
}

export function ProfileSection({ value, email, emailVerified: _emailVerified, onSaved }: { value: Profile; email: string; emailVerified: boolean; onSaved: () => Promise<void> }) {
  const [profile, setProfile] = useState(value); const [nextEmail, setNextEmail] = useState(email); const [message, setMessage] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [avatarBusy, setAvatarBusy] = useState(false); const [avatarError, setAvatarError] = useState(""); const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const scopeRef = useRef<{ active: boolean; accountId: string } | null>(null);
  const [sessionChanged, setSessionChanged] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    const scope = { active: true, accountId: value.userId };
    scopeRef.current = scope;
    const stop = platform.auth.subscribe(user => { if (user?.id !== scope.accountId && scope.active) { scope.active = false; setSessionChanged(true); setBusy(false); setAvatarBusy(false); } });
    return () => { scope.active = false; stop(); };
  }, [value.userId]);
  const startOperation = () => {
    if (inFlight.current) return null;
    const scope = scopeRef.current;
    if (!scope?.active) { setError("Your session changed. Reload the profile before making changes."); return null; }
    inFlight.current = true;
    return () => { if (!scope.active || scopeRef.current !== scope) throw new Error("Your session changed. Check your account before retrying; an earlier request may have completed."); };
  };
  const uploadAvatar = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError(`That image is ${(file.size / (1024 * 1024)).toFixed(1)} MB — 5 MB or smaller, please.`);
      return;
    }
    const check = startOperation(); if (!check) return;
    setAvatarBusy(true); setError(""); setMessage(""); setAvatarError("");
    try {
      const result = await apiFetch<{ avatarUrl: string }>("/api/account/avatar", { method: "POST", headers: { "Content-Type": file.type }, body: file }, check);
      check();
      setProfile((current) => ({ ...current, avatarUrl: result.avatarUrl }));
      await platform.auth.updateProfileMetadata({ displayName: profile.displayName ?? "", avatarUrl: result.avatarUrl }, check);
      check(); setMessage("Avatar uploaded and saved to your profile.");
    } catch (cause) { if (scopeRef.current?.active) setError(`Could not confirm the avatar update; inspect your profile before retrying. ${cause instanceof Error ? cause.message : ""}`); }
    finally { inFlight.current = false; if (scopeRef.current?.active) setAvatarBusy(false); }
  };
  const save = async () => {
    const check = startOperation(); if (!check) return;
    setBusy(true); setError(""); setMessage("");
    try {
      if (!platform.profile) throw new Error("Profile backend unavailable.");
      await platform.profile.save(profile, check); check();
      await platform.auth.updateProfileMetadata({ displayName: profile.displayName ?? "", avatarUrl: profile.avatarUrl }, check); check();
      if (nextEmail !== email) { await platform.auth.updateEmail(nextEmail, check); check(); }
      setThemePreference(profile.theme ?? "system");
      await onSaved(); check();
      setMessage(nextEmail !== email ? "Profile saved. Confirm your new email address to complete the email change." : "Profile saved.");
    } catch (cause) { if (scopeRef.current?.active) setError(`Profile changes may be partially complete. Check your profile and email before retrying. ${cause instanceof Error ? cause.message : ""}`); }
    finally { inFlight.current = false; if (scopeRef.current?.active) setBusy(false); }
  };
  return <Panel className="p-5"><h2 className="text-[15px] font-extrabold">Profile</h2><div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label="Name"><TextInput value={profile.displayName ?? ""} onChange={(event) => setProfile({ ...profile, displayName: event.target.value })} /></Field><Field label="Email"><TextInput type="email" value={nextEmail} onChange={(event) => setNextEmail(event.target.value)} /></Field><div className="sm:col-span-2 flex items-center gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/60"><div className="relative shrink-0">{profile.avatarUrl ? <img src={profile.avatarUrl} alt="Avatar" className="size-14 rounded-full object-cover ring-2 ring-zinc-200 dark:ring-zinc-700" /> : <div className="size-14 rounded-full bg-zinc-200 flex items-center justify-center dark:bg-zinc-800"><UserRound size={22} className="text-zinc-400" /></div>}{avatarBusy && <span className="absolute inset-0 rounded-full bg-zinc-950/40 flex items-center justify-center"><Loader2 size={16} className="animate-spin text-white" /></span>}</div><div className="min-w-0 flex-1"><p className="text-[13px] font-semibold">Avatar</p><p className="text-[11.5px] text-zinc-500">PNG, JPEG, WebP or GIF — up to 5 MB. Or paste a URL in the field below.</p><div className="mt-2 flex flex-wrap items-center gap-2"><Btn variant="primary" className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-[12.5px]" onClick={() => avatarInputRef.current?.click()} disabled={avatarBusy || busy || sessionChanged}>{avatarBusy ? <span className="inline-flex items-center gap-1.5"><Loader2 size={13} className="animate-spin" />Uploading…</span> : <span className="inline-flex items-center gap-1.5"><Camera size={13} />Upload photo</span>}</Btn>{profile.avatarUrl ? <Btn variant="ghost" className="px-2.5 py-1.5 text-[12.5px] text-zinc-500" onClick={() => { setProfile({ ...profile, avatarUrl: "" }); }}>Remove</Btn> : null}</div></div><input ref={avatarInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); event.target.value = ""; }} /></div>{avatarError && <p className="sm:col-span-2 text-[12px] font-medium text-red-600">{avatarError}</p>}<Field label="Avatar URL" hint="Optional — paste an HTTPS image URL instead of uploading."><TextInput value={profile.avatarUrl ?? ""} onChange={(event) => setProfile({ ...profile, avatarUrl: event.target.value })} /></Field><Field label="Timezone"><TextInput value={profile.timezone ?? "UTC"} onChange={(event) => setProfile({ ...profile, timezone: event.target.value })} /></Field><Field label="Locale"><TextInput value={profile.locale ?? "en"} onChange={(event) => setProfile({ ...profile, locale: event.target.value })} /></Field><Field label="Theme"><Select value={profile.theme ?? "system"} onChange={(event) => setProfile({ ...profile, theme: event.target.value as Profile["theme"] })}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></Select></Field></div>{sessionChanged && <div className="mt-3" role="alert">Your session changed. Reload the profile before making changes. An earlier request may have completed.</div>}{error && <div className="mt-3"><ErrorCallout title="Cannot save profile" message={error} /></div>}{message && <p className="mt-3 text-[13px] text-emerald-600">{message}</p>}<Btn variant="primary" className="mt-4" onClick={save} disabled={busy || avatarBusy || sessionChanged}>{busy ? "Saving…" : "Save profile"}</Btn></Panel>;
}

function useListAction(onChanged: () => Promise<void>) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const run = async (action: () => Promise<unknown>) => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError("");
    try { await action(); await onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The request failed. Please try again."); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return { error, busy, run };
}

export function FavoritesSection({ favorites, onNav, onChanged }: { favorites: Favorite[]; onNav: (route: string) => void; onChanged: () => Promise<void> }) {
  const { error, busy, run } = useListAction(onChanged);
  return <>
    {error && <div role="alert" className="mb-3"><ErrorCallout title="Could not update favorite" message={error} /></div>}
    <AccountBlock title="Synced favorites" empty="Favorite a public tool, toolkit, workflow or integration to see it here.">{favorites.map(favorite => {
      const tool = favorite.kind === "tool" ? TOOL_MAP[favorite.targetId] : null;
      const workflow = favorite.kind === "workflow" ? WORKFLOW_TEMPLATES.find(item => item.id === favorite.targetId) : null;
      const integration = favorite.kind === "integration" ? INTEGRATIONS.find(item => item.id === favorite.targetId) : null;
      const name = tool?.name ?? workflow?.name ?? integration?.name ?? favorite.targetId;
      const route = tool?.route ?? (workflow ? "/workflows" : integration ? "/integrations" : `/categories/${favorite.targetId}`);
      return <div key={favorite.id} className="flex items-center gap-2 border-b border-zinc-100 py-2.5 last:border-0 dark:border-zinc-800"><Star size={14} className="text-amber-400" fill="currentColor" /><button type="button" onClick={() => onNav(route)} className="min-w-0 flex-1 break-words text-left text-[13px] font-semibold">{name}<span className="ml-2 text-[10px] uppercase text-zinc-400">{favorite.kind}</span></button><Btn variant="ghost" className="px-2 py-1" disabled={busy} title={`Remove ${name} from favorites`} onClick={() => { void run(() => platform.favorites.toggle(favorite.kind, favorite.targetId)); }}><Trash2 size={13} aria-hidden="true" /><span className="sr-only">Remove {name} from favorites</span></Btn></div>;
    })}</AccountBlock>
  </>;
}

export function WorkflowsSection({ workflows, onNav, onChanged }: { workflows: SavedWorkflow[]; onNav: (route: string) => void; onChanged: () => Promise<void> }) {
  const { error, busy, run } = useListAction(onChanged);
  return <>
    {error && <div role="alert" className="mb-3"><ErrorCallout title="Could not delete workflow" message={error} /></div>}
    <AccountBlock title="Saved workflows" empty="Save a workflow from the workflow library to sync it here.">{workflows.map(workflow => <div key={workflow.id} className="flex items-center gap-3 border-b border-zinc-100 py-3 last:border-0 dark:border-zinc-800"><WorkflowIcon size={15} className="text-emerald-500" /><button type="button" onClick={() => onNav("/workflows")} className="min-w-0 flex-1 break-words text-left"><span className="block text-[13px] font-semibold">{workflow.name}</span><span className="block text-[11.5px] text-zinc-500">{workflow.steps.length} steps · updated {new Date(workflow.updatedAt).toLocaleDateString()}</span></button><Btn variant="ghost" className="px-2 py-1" disabled={busy} title={`Delete ${workflow.name}`} onClick={() => { if (window.confirm(`Delete workflow “${workflow.name}”?`)) void run(() => platform.workflows.remove(workflow.id)); }}><Trash2 size={13} aria-hidden="true" /><span className="sr-only">Delete {workflow.name}</span></Btn></div>)}</AccountBlock>
  </>;
}

export function PresetsSection({ presets, onChanged }: { presets: SavedPreset[]; onChanged: () => Promise<void> }) {
  const { error, busy, run } = useListAction(onChanged);
  return <>
    {error && <div role="alert" className="mb-3"><ErrorCallout title="Could not delete preset" message={error} /></div>}
    <AccountBlock title="Saved presets" empty="Save non-sensitive tool configuration from a supported tool to sync it here.">{presets.map(preset => <div key={preset.id} className="flex items-center gap-3 border-b border-zinc-100 py-3 last:border-0 dark:border-zinc-800"><Bookmark size={15} className="text-emerald-500" /><div className="min-w-0 flex-1"><span className="block break-words text-[13px] font-semibold">{preset.name}</span><span className="block text-[11.5px] text-zinc-500">{TOOL_MAP[preset.toolId]?.name ?? preset.toolId} · {Object.keys(preset.config).length} configuration values</span></div><Btn variant="ghost" className="px-2 py-1" disabled={busy} title={`Delete ${preset.name}`} onClick={() => { if (window.confirm(`Delete preset “${preset.name}”?`)) void run(() => platform.presets.remove(preset.id)); }}><Trash2 size={13} aria-hidden="true" /><span className="sr-only">Delete {preset.name}</span></Btn></div>)}</AccountBlock>
  </>;
}

export function ApiKeysSection({ userId, keys, onChanged, repository = platform.apiKeys }: { userId: string; keys: ApiKeyMetadata[]; onChanged: () => Promise<void>; repository?: typeof platform.apiKeys }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiKeyMetadata["scopes"]>(["tools:execute"]);
  const [secret, setSecret] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const actionInProgress = useRef(false);
  const create = async () => {
    if (actionInProgress.current || secret || !name.trim() || !scopes.length) return;
    actionInProgress.current = true;
    setBusy(true); setError(""); setWarning("");
    try {
      if (!repository) throw new Error("API-key backend unavailable.");
      const result = await repository.create({ userId, name: name.trim(), scopes });
      setSecret(result.secret); setCopied(false); setName("");
      try { await onChanged(); } catch { setWarning("Key created, but the list could not refresh. Save this key before leaving the page."); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create key."); }
    finally { actionInProgress.current = false; setBusy(false); }
  };
  const revoke = async (key: ApiKeyMetadata) => {
    if (actionInProgress.current || !repository || !window.confirm(`Revoke ${key.name}?`)) return;
    actionInProgress.current = true;
    setBusy(true); setError(""); setWarning("");
    try {
      await repository.revoke(key.id);
      try { await onChanged(); } catch { setWarning("Key revoked, but the list could not refresh. Reload to see its current state."); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not revoke key."); }
    finally { actionInProgress.current = false; setBusy(false); }
  };
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(secret);
      setCopied(true); setWarning("");
    } catch { setCopied(false); setWarning("Could not copy automatically. Select and copy the key manually before leaving."); }
  };
  const toggle = (scope: ApiKeyMetadata["scopes"][number]) => setScopes(current => current.includes(scope) ? current.filter(item => item !== scope) : [...current, scope]);
  return <div className="space-y-4">
    <Panel className="p-4">
      <h2 className="text-[14px] font-extrabold">Create API key</h2>
      <p className="mt-1 text-[12px] text-zinc-500">The full key is returned once. Only its SHA-256 hash is stored server-side.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Name" className="min-w-0 flex-1"><TextInput value={name} onChange={event => setName(event.target.value)} placeholder="dev-machine" maxLength={100} /></Field>
        {(["tools:read", "tools:execute", "workflows:execute"] as const).map(scope => <Check key={scope} label={scope} checked={scopes.includes(scope)} onChange={() => toggle(scope)} />)}
        <Btn variant="primary" onClick={() => { void create(); }} disabled={busy || !!secret || !name.trim() || !scopes.length}>{busy ? "Please wait…" : "Create key"}</Btn>
      </div>
      {error && <div className="mt-3" role="alert"><ErrorCallout title="API key request failed" message={error} /></div>}
      {warning && <p role="alert" className="mt-3 text-[12px] text-amber-800 dark:text-amber-200">{warning}</p>}
      {secret && <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
        <p className="text-[12px] font-bold text-amber-800 dark:text-amber-200">Save this key now. It cannot be displayed again.</p>
        <div className="mt-2 flex items-start gap-2"><code className="min-w-0 flex-1 break-all rounded-lg bg-white p-2 font-mono text-[12px] dark:bg-zinc-950">{secret}</code><Btn variant="ghost" className="shrink-0 px-2 py-1" onClick={() => { void copy(); }}>{copied ? "Copied" : "Copy"}</Btn></div>
        <Btn className="mt-2" disabled={busy} onClick={() => { if (window.confirm("Have you saved this key? It cannot be displayed again.")) { setSecret(""); setCopied(false); setWarning(""); } }}>I saved this key</Btn>
      </div>}
    </Panel>
    <AccountBlock title="API keys" empty="No API keys yet.">{keys.map(key => <div key={key.id} className="flex flex-wrap items-center gap-3 border-b border-zinc-100 py-3 last:border-0 dark:border-zinc-800"><KeyRound size={15} className="text-zinc-400" /><div className="min-w-0 flex-1"><span className="block break-words text-[13px] font-semibold">{key.name} <code className="ml-1 font-mono text-[10px] text-zinc-400">{key.prefix}…</code></span><span className="block break-words text-[11.5px] text-zinc-500">Created {new Date(key.createdAt).toLocaleDateString()} · Last used {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : "never"} · {key.revokedAt ? "revoked" : key.scopes.join(", ")}</span></div>{!key.revokedAt && <Btn variant="danger" className="py-1" disabled={busy} onClick={() => { void revoke(key); }}>Revoke</Btn>}</div>)}</AccountBlock>
  </div>;
}

function UsageSection({ usage, user }: { usage: UsageSummary; user: User }) {
  const apiLimit = platform.capabilities.getLimit(user, "api_requests_per_month");
  const remaining = apiLimit === null ? null : Math.max(0, apiLimit - usage.apiRequests);
  const periodStart = new Date(usage.periodStart);
  const resetsOn = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1)).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return <Panel className="p-5"><h2 className="text-[15px] font-extrabold">Usage since {new Date(usage.periodStart).toLocaleDateString()}</h2><p className="mt-1 text-[12.5px] text-zinc-500">Only operation names, IDs, counts and timestamps are recorded. Inputs and outputs are excluded.</p><p className="mt-1 text-[12.5px] text-zinc-500">API usage · {remaining === null ? "unlimited API requests" : `${remaining.toLocaleString()} of ${(apiLimit ?? 0).toLocaleString()} API requests remaining`} this month · resets {resetsOn}.</p><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5"><Stat label="Tool runs" value={usage.toolRuns.toLocaleString()} /><Stat label="Workflow runs" value={usage.workflowRuns.toLocaleString()} /><Stat label="API requests" value={`${usage.apiRequests.toLocaleString()} / ${apiLimit ?? "∞"}`} /><Stat label="API remaining" value={remaining === null ? "∞" : remaining.toLocaleString()} /><Stat label="Integration calls" value={usage.integrationCalls.toLocaleString()} /></div></Panel>;
}

type TeamRow = { id: string; name: string; created_at: string; role: "owner" | "admin" | "member"; memberCount: number };
type TeamWorkflowRow = { id: string; name: string; description: string; steps: Array<{ id: string; operationId: string; label?: string; config?: Record<string, boolean | number | string> }>; updated_at: string };
type TeamMemberRow = { userId: string; role: "owner" | "admin" | "member"; displayName: string | null };
type TeamCollectionRow = { id: string; name: string; description: string; updated_at: string };
type TeamCollectionItemRow = { collection_id: string; kind: string; target_id: string; sort_order: number };
type TeamInvitationRow = { id: string; email: string; role: string; expires_at: string; revoked_at: string | null; accepted_at: string | null };
type MyInvitationRow = { id: string; teamId: string; teamName: string; role: string; expiresAt: string };

/* p14: per-card run box for shared team workflows. Self-contained state so
   the team panel stays simple; runs hit POST .../run (member-attributed quota). */
function TeamWorkflowRunBox({ teamId, wfId }: { teamId: string; wfId: string }) {
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ output?: unknown; steps?: Array<{ operationId: string; durationMs: number }>; error?: string } | null>(null);
  async function run() {
    if (running) return;
    setRunning(true);
    try {
      const r = await apiFetch<{ output?: unknown; steps?: Array<{ operationId: string; durationMs: number }> }>(`/api/account/teams/${teamId}/workflows/${wfId}/run`, { method: "POST", body: JSON.stringify({ input }) });
      setResult({ output: r.output ?? null, steps: r.steps ?? [] });
    } catch (cause) {
      setResult({ error: cause instanceof Error ? cause.message : "Run failed." });
    } finally {
      setRunning(false);
    }
  }
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <input aria-label="Workflow run input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Run input" maxLength={100000} className="min-w-0 flex-1 rounded-md border border-zinc-200 bg-transparent px-2 py-1 text-[12px] dark:border-zinc-700" />
      <Btn disabled={running} onClick={() => { void run(); }}>Run</Btn>
      {result ? (
        <div className="mt-1 w-full rounded-lg border border-zinc-200 p-2 text-[11.5px] dark:border-zinc-700">
          {result.error ? <span className="font-medium text-red-600 dark:text-red-400">{result.error}</span> : <span className="break-all font-mono">{typeof result.output === "string" ? result.output : JSON.stringify(result.output ?? null)}</span>}
        </div>
      ) : null}
    </div>
  );
}

export function TeamsSection({ user }: { user: User }) {
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const teamCardRefs = useRef(new Map<string, HTMLButtonElement>());
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const focusAfterNavigation = useRef<{ target: "details" | "card"; teamId: string } | null>(null);
  const [name, setName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [teamWfs, setTeamWfs] = useState<Record<string, TeamWorkflowRow[]>>({});
  const [teamMembers, setTeamMembers] = useState<Record<string, TeamMemberRow[]>>({});
  const [myWorkflows, setMyWorkflows] = useState<SavedWorkflow[]>([]);
  const [teamCols, setTeamCols] = useState<Record<string, TeamCollectionRow[]>>({});
  const [teamColItems, setTeamColItems] = useState<Record<string, TeamCollectionItemRow[]>>({});
  const [itemKinds, setItemKinds] = useState<Record<string, string>>({});
  const [itemTargets, setItemTargets] = useState<Record<string, string>>({});
  const [colName, setColName] = useState("");
  const [teamInvites, setTeamInvites] = useState<Record<string, TeamInvitationRow[]>>({});
  const [myInvites, setMyInvites] = useState<MyInvitationRow[]>([]);
  const [shareId, setShareId] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const activeRef = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => { activeRef.current = true; return () => { activeRef.current = false; }; }, []);
  const checkTeamScope = () => { if (!activeRef.current) throw new Error("Account changed. Check your account before retrying."); };
  const enabled = platform.capabilities.hasFeature(user, "team_workspaces");
  const memberLimit = platform.capabilities.getLimit(user, "team_members");

  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "failed">("loading");
  const loadRevision = useRef(0);
  const load = useCallback(async () => {
    const revision = ++loadRevision.current;
    const isCurrent = () => activeRef.current && revision === loadRevision.current;
    const checkCurrent = () => { if (!isCurrent()) throw new Error("Team load is no longer current."); };
    const array = <T,>(value: T[] | undefined): T[] => {
      if (!Array.isArray(value)) throw new Error("Invalid team data.");
      return value;
    };
    setLoadStatus("loading");
    try {
      const data = await apiFetch<{ teams: TeamRow[] }>("/api/account/teams");
      checkCurrent();
      const list = array(data.teams);
      const [teamData, mineInv, mine] = await Promise.all([
        Promise.all(list.map(async (team) => {
          const base = `/api/account/teams/${encodeURIComponent(team.id)}`;
          const [workflows, members, collections, invitations] = await Promise.all([
            apiFetch<{ workflows: TeamWorkflowRow[] }>(`${base}/workflows`),
            apiFetch<{ members: TeamMemberRow[] }>(`${base}/members`),
            apiFetch<{ collections: TeamCollectionRow[] }>(`${base}/collections`),
            team.role === "member" ? Promise.resolve({ invitations: [] as TeamInvitationRow[] }) : apiFetch<{ invitations: TeamInvitationRow[] }>(`${base}/invitations`),
          ]);
          checkCurrent();
          const cols = array(collections.collections);
          const items = await Promise.all(cols.map(async col => [
            `${team.id}/${col.id}`,
            array((await apiFetch<{ items: TeamCollectionItemRow[] }>(`${base}/collections/${encodeURIComponent(col.id)}/items`)).items),
          ] as const));
          return { id: team.id, workflows: array(workflows.workflows), members: array(members.members), collections: cols, invitations: array(invitations.invitations), items };
        })),
        apiFetch<{ invitations: MyInvitationRow[] }>("/api/account/invitations"),
        platform.workflows.list(),
      ]);
      checkCurrent();
      const invitations = array(mineInv.invitations);
      const workflows = array(mine);
      setTeams(list);
      setTeamWfs(Object.fromEntries(teamData.map(t => [t.id, t.workflows])));
      setTeamMembers(Object.fromEntries(teamData.map(t => [t.id, t.members])));
      setTeamCols(Object.fromEntries(teamData.map(t => [t.id, t.collections])));
      setTeamInvites(Object.fromEntries(teamData.map(t => [t.id, t.invitations])));
      setTeamColItems(Object.fromEntries(teamData.flatMap(t => t.items)));
      setMyInvites(invitations);
      setMyWorkflows(workflows);
      setLoadStatus("ready");
    } catch {
      if (isCurrent()) setLoadStatus("failed");
    }
  }, []);

useEffect(() => { if (enabled) void load(); }, [enabled, load]);
useEffect(() => {
  if (loadStatus === "ready" && selectedTeamId && !teams.some(team => team.id === selectedTeamId)) setSelectedTeamId(null);
}, [loadStatus, selectedTeamId, teams]);
useEffect(() => {
  if (loadStatus !== "ready" || !focusAfterNavigation.current) return;
  const focus = focusAfterNavigation.current;
  if (focus.target === "details" && selectedTeamId === focus.teamId) detailHeadingRef.current?.focus();
  else if (focus.target === "card" && !selectedTeamId) teamCardRefs.current.get(focus.teamId)?.focus();
  else return;
  focusAfterNavigation.current = null;
}, [loadStatus, selectedTeamId]);
const navigateTeam = (id: string | null) => {
  if (busyRef.current) return;
  const previous = selectedTeamId;
  setMemberEmail(""); setShareId(""); setColName(""); setItemKinds({}); setItemTargets({}); setError("");
  if (id) focusAfterNavigation.current = { target: "details", teamId: id };
  else if (previous) focusAfterNavigation.current = { target: "card", teamId: previous };
  setSelectedTeamId(id);
};

async function act(request: () => Promise<unknown>) {
    if (busyRef.current || loadStatus !== "ready") return;
    busyRef.current = true; setBusy(true); setError("");
    try { checkTeamScope(); await request(); checkTeamScope(); await load(); }
    catch (cause) { if (activeRef.current) setError(cause instanceof Error ? cause.message : "Could not confirm the request. Check the current state before retrying."); }
    finally { busyRef.current = false; if (activeRef.current) setBusy(false); }
  }

if (!enabled) return <Panel className="p-5"><h2 className="text-[15px] font-extrabold">Teams</h2><p className="mt-3 rounded-xl border border-dashed border-zinc-300 p-4 text-[13px] leading-relaxed text-zinc-500 dark:border-zinc-700">Team workspaces are not currently available for this account.</p></Panel>;
if (loadStatus !== "ready") return <Panel className="p-5"><h2 className="text-[15px] font-extrabold">Teams</h2>{loadStatus === "loading" ? <p role="status" className="mt-3 text-[13px] text-zinc-500">Loading team data…</p> : <div role="alert" className="mt-3 text-[13px] text-red-700 dark:text-red-300"><p>Team data could not be loaded. A previous action may have completed; check the current state before retrying it.</p><Btn className="mt-2" onClick={() => void load()}>Retry loading teams</Btn></div>}</Panel>;

return <div className="du-team-page">
    {error ? <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-[12.5px] text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</div> : null}
    {!selectedTeamId ? <>
      <div className="du-team-intro">
        <div><span className="du-team-eyebrow"><Users size={14} aria-hidden="true" /> YOUR WORKSPACES</span>
          <h2>Work better together.</h2>
          <p>Bring your people, workflows and collections together. Choose a team to open its workspace.</p>
        </div>
        <div className="du-team-intro-count"><strong>{teams.length}</strong><span>team{teams.length === 1 ? "" : "s"}<br />in your workspace</span></div>
      </div>
      <div className="du-team-create">
        <div className="du-team-create-copy"><span className="du-team-create-icon"><Users size={19} aria-hidden="true" /></span><span><strong>Create a team</strong><small>Start a space for your next project.</small></span></div>
        <div className="du-team-create-form">
          <input className="du-team-input" aria-label="New team name" placeholder="Name your team" value={name} onChange={(event) => setName(event.target.value)} />
          <Btn variant="primary" aria-label="Create team" disabled={busy || !name.trim()} onClick={() => { const chosen = name.trim(); void act(async () => { await apiFetch("/api/account/teams", { method: "POST", body: JSON.stringify({ name: chosen }) }); setName(""); }); }}>Create team</Btn>
        </div>
      </div>
      {myInvites.length ? <div className="du-team-notice"><strong>Your team invitations</strong>{myInvites.map((inv) => <p key={inv.id}><b>{inv.teamName}</b> invites you as {inv.role}. Acceptance temporarily unavailable.</p>)}</div> : null}
      <div className="du-team-list-heading"><div><span className="du-team-eyebrow">YOUR TEAMS</span><h3>Team spaces</h3></div><span>{teams.length} total</span></div>
      {teams.length === 0 ? <div className="du-team-empty"><Users size={23} aria-hidden="true" /><strong>No teams yet</strong><p>Create a team above to get started.</p></div> : <div className="du-team-grid">
        {teams.map(team => <button key={team.id} type="button" className="du-team-card" disabled={busy} ref={node => { if (node) teamCardRefs.current.set(team.id, node); else teamCardRefs.current.delete(team.id); }} onClick={() => navigateTeam(team.id)}>
          <span className="du-team-card-top"><span className="du-team-avatar" aria-hidden="true">{team.name.trim().slice(0, 1).toUpperCase() || "T"}</span><span className="du-team-role">{team.role}</span><ArrowUpRight className="du-team-card-arrow" size={19} aria-hidden="true" /></span>
          <span className="du-team-card-name">{team.name}</span><span className="du-team-card-subtitle">Your shared workspace</span>
          <span className="du-team-card-meta"><span><Users size={14} aria-hidden="true" /> {team.memberCount} member{team.memberCount === 1 ? "" : "s"}</span><span><WorkflowIcon size={14} aria-hidden="true" /> {(teamWfs[team.id] ?? []).length} workflow{(teamWfs[team.id] ?? []).length === 1 ? "" : "s"}</span><span><FolderOpen size={14} aria-hidden="true" /> {(teamCols[team.id] ?? []).length} collection{(teamCols[team.id] ?? []).length === 1 ? "" : "s"}</span></span>
          <span className="du-team-card-link">Open workspace <ArrowUpRight size={15} aria-hidden="true" /></span>
        </button>)}
      </div>}
      <p className="du-team-limit">Member limit on this plan: {memberLimit === null ? "unlimited" : memberLimit}. Members are added by account email.</p>
    </> : teams.filter(team => team.id === selectedTeamId).map(team => <section key={team.id} className="du-team-detail" aria-labelledby="team-workspace-heading">
      <button type="button" className="du-team-back" disabled={busy} onClick={() => navigateTeam(null)}><ArrowLeft size={16} aria-hidden="true" /> All teams</button>
      <div className="du-team-detail-header"><span className="du-team-avatar du-team-avatar-large" aria-hidden="true">{team.name.trim().slice(0, 1).toUpperCase() || "T"}</span><div className="min-w-0"><span className="du-team-eyebrow">TEAM WORKSPACE</span><h2 id="team-workspace-heading" ref={detailHeadingRef} tabIndex={-1}>{team.name}</h2><p>Manage your team and shared resources in one place.</p></div><span className="du-team-role">{team.role}</span></div>
      <div className="du-team-summary"><span><Users size={16} aria-hidden="true" /><b>{team.memberCount}</b> member{team.memberCount === 1 ? "" : "s"}</span><span><Layers3 size={16} aria-hidden="true" /><b>{(teamWfs[team.id] ?? []).length}</b> workflows</span><span><FolderOpen size={16} aria-hidden="true" /><b>{(teamCols[team.id] ?? []).length}</b> collections</span></div>
      <div className="du-team-detail-block"><div className="du-team-section-heading"><Users size={17} aria-hidden="true" /><div><h3>Members</h3><p>People in this workspace</p></div></div>
          {(teamMembers[team.id] ?? []).length === 0 ? null : <div className="mt-2">
            {(teamMembers[team.id] ?? []).map((m) => (
              <div key={m.userId} className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[12.5px]"><span className="font-medium">{m.displayName ?? "Unnamed member"}</span>{m.userId === user.id ? <span className="text-zinc-400"> (you)</span> : null} <span className="ml-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10.5px] font-semibold capitalize text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{m.role}</span></span>
                {m.userId !== user.id && (team.role === "owner" || (team.role === "admin" && m.role === "member")) ? <Btn variant="danger" className="py-1" disabled={busy} onClick={() => { if (confirm(`Remove ${m.displayName ?? "this member"} from the team?`)) void act(async () => { await apiFetch(`/api/account/teams/${team.id}/members/${m.userId}`, { method: "DELETE" }); }); }}>Remove</Btn> : null}
              </div>
            ))}
          </div>}
          {team.role !== "member" ? <div className="mt-2 flex gap-2">
            <input type="email" aria-label={`Add member email to ${team.name}`} className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-[13px] outline-none focus:border-emerald-500 dark:border-zinc-700" placeholder="member@example.com" value={memberEmail} onChange={(event) => setMemberEmail(event.target.value)} />
            <Btn disabled={busy || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(memberEmail.trim())} onClick={() => { const email = memberEmail.trim(); void act(async () => { await apiFetch(`/api/account/teams/${team.id}/members`, { method: "POST", body: JSON.stringify({ email }) }); }); setMemberEmail(""); }}>Add</Btn>
          </div> : null}
          <div className="mt-2 flex gap-2">
            <Btn disabled={busy} onClick={() => { if (window.confirm(`Leave team “${team.name}”?`)) void act(async () => { await apiFetch(`/api/account/teams/${team.id}/members/${user.id}`, { method: "DELETE" }); }); }}>Leave</Btn>{team.role === "owner" ? <span className="text-[12px] text-zinc-500">Ownership transfer temporarily unavailable</span> : null}
            {team.role === "owner" ? <Btn disabled={busy} onClick={() => { if (window.confirm(`Permanently delete team “${team.name}” and its shared data?`)) void act(async () => { await apiFetch(`/api/account/teams/${team.id}`, { method: "DELETE" }); }); }}><Trash2 size={13} /> Delete team</Btn> : null}
          </div>
      </div>
      <div className="du-team-detail-block">
            {team.role !== "member" ? <>
              <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">Invitations</p>
              <p className="mt-1 text-[12px] text-zinc-500">Creating and accepting invitations is temporarily unavailable. Existing invitations may still be revoked.</p>
              {(teamInvites[team.id] ?? []).filter((iv) => !iv.revoked_at && !iv.accepted_at).length === 0 ? <p className="mt-1 text-[12px] text-zinc-500">No pending invitations.</p> : (teamInvites[team.id] ?? []).filter((iv) => !iv.revoked_at && !iv.accepted_at).map((iv) => (
                <div key={iv.id} className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-[12px] text-zinc-500"><span className="font-medium">{iv.email}</span> · {iv.role}</span>
                  {team.role !== "member" ? <Btn disabled={busy} onClick={() => { if (busy) return; if (confirm(`Revoke the invitation for ${iv.email}?`)) void act(async () => { await apiFetch(`/api/account/teams/${team.id}/invitations/${iv.id}`, { method: "DELETE" }); }); }}>Revoke</Btn> : null}
                </div>
              ))}
            </> : null}
          <div className="du-team-section-heading"><WorkflowIcon size={17} aria-hidden="true" /><div><h3>Shared workflows</h3><p>Automations available to this team</p></div></div>
            {(teamWfs[team.id] ?? []).length === 0 ? <p className="mt-1 text-[12px] text-zinc-500">None yet.</p> : (teamWfs[team.id] ?? []).map((wf) => (
                            <div key={wf.id}>
<TeamWorkflowRunBox teamId={team.id} wfId={wf.id} />
<div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium">{wf.name}</span>
                <span className="flex gap-1">
                  <Btn disabled={busy} onClick={() => { void act(async () => { await copyTeamWorkflow(wf, platform.workflows, checkTeamScope); }); }}>Copy to mine</Btn>
                  {team.role !== "member" ? <Btn disabled={busy} aria-label={`Delete shared workflow ${wf.name}`} onClick={() => { if (window.confirm(`Delete shared workflow “${wf.name}”?`)) void act(async () => { await apiFetch(`/api/account/teams/${team.id}/workflows/${wf.id}`, { method: "DELETE" }); }); }}><Trash2 size={13} /></Btn> : null}
                </span>
              </div>
              </div>
            ))}
            {team.role !== "member" ? <div className="mt-2 flex gap-2">
              <select aria-label={`Choose a workflow to share with ${team.name}`} className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-[13px] outline-none focus:border-emerald-500 dark:border-zinc-700" value={shareId} onChange={(event) => setShareId(event.target.value)}>
                <option value="">Select one of your workflows…</option>
                {myWorkflows.map((wf) => <option key={wf.id} value={wf.id}>{wf.name}</option>)}
              </select>
              <Btn disabled={busy || !shareId.trim()} onClick={() => { if (busy) return; const id = shareId.trim(); const wf = myWorkflows.find((row) => row.id === id); if (!wf) { setError("Pick one of your workflows first."); return; } void act(async () => { await apiFetch(`/api/account/teams/${team.id}/workflows/${id}`, { method: "PUT", body: JSON.stringify({ name: wf.name, description: wf.description, steps: wf.steps }) }); }); setShareId(""); }}>Share</Btn>
            </div> : null}
          </div>
          <div className="du-team-detail-block">
            <div className="du-team-section-heading"><FolderOpen size={17} aria-hidden="true" /><div><h3>Shared collections</h3><p>Resources kept together</p></div></div>
            <p className="mt-1 text-[12px] text-zinc-500">Copying creates a new personal collection. If its copy name already exists, rename it first. If copying fails, inspect your collections before retrying.</p>
            {(teamCols[team.id] ?? []).length === 0 ? <p className="mt-1 text-[12px] text-zinc-500">None yet.</p> : (teamCols[team.id] ?? []).map((col) => {
              const k2 = `${team.id}/${col.id}`;
              return <div key={col.id} className="mt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-medium">{col.name}{col.description ? <span className="text-zinc-400"> — {col.description}</span> : null}</span>
                  <span className="flex gap-1">
                    <Btn disabled={busy} onClick={() => { void act(async () => { await apiFetch(`/api/account/teams/${team.id}/collections/${col.id}/copy`, { method: "POST" }); }); }}>Copy to mine</Btn>
                    {team.role !== "member" ? <Btn variant="danger" className="py-1" disabled={busy} aria-label={`Delete shared collection ${col.name}`} onClick={() => { if (busy) return; if (confirm(`Delete shared collection "${col.name}"?`)) void act(async () => { await apiFetch(`/api/account/teams/${team.id}/collections/${col.id}`, { method: "DELETE" }); }); }}><Trash2 size={13} /></Btn> : null}
                  </span>
                </div>
                {(teamColItems[k2] ?? []).length === 0 ? <p className="mt-1 text-[12px] text-zinc-500">No items.</p> : (teamColItems[k2] ?? []).map((it) => (
                  <div key={it.target_id} className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-[12px] text-zinc-500"><span className="font-semibold capitalize">{it.kind}</span> · {it.target_id}</span>
                    {team.role !== "member" ? <Btn disabled={busy} onClick={() => { void act(async () => { await apiFetch(`/api/account/teams/${team.id}/collections/${col.id}/items/${encodeURIComponent(it.target_id)}`, { method: "DELETE" }); }); }}>Remove</Btn> : null}
                  </div>
                ))}
                {team.role !== "member" ? <div className="mt-1 flex gap-1">
                  <select aria-label={`Item type for ${col.name}`} className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 text-[12px] outline-none focus:border-emerald-500 dark:border-zinc-700" value={itemKinds[k2] ?? "tool"} onChange={(event) => setItemKinds({ ...itemKinds, [k2]: event.target.value })}>
                    <option value="tool">tool</option><option value="toolkit">toolkit</option><option value="workflow">workflow</option><option value="integration">integration</option>
                  </select>
                  <input aria-label={`Target ID for ${col.name}`} className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-1 text-[12px] outline-none focus:border-emerald-500 dark:border-zinc-700" placeholder="target id, e.g. base64.encode" value={itemTargets[k2] ?? ""} onChange={(event) => setItemTargets({ ...itemTargets, [k2]: event.target.value })} />
                  <Btn disabled={busy || !(itemTargets[k2] ?? "").trim()} onClick={() => { if (busy) return; const target = (itemTargets[k2] ?? "").trim(); const kind = itemKinds[k2] ?? "tool"; void act(async () => { await apiFetch(`/api/account/teams/${team.id}/collections/${col.id}/items`, { method: "POST", body: JSON.stringify({ kind, targetId: target }) }); }); setItemTargets({ ...itemTargets, [k2]: "" }); }}>Add</Btn>
                </div> : null}
              </div>;
            })}
            {team.role !== "member" ? <div className="mt-2 flex gap-2">
              <input aria-label={`New shared collection name for ${team.name}`} className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-[13px] outline-none focus:border-emerald-500 dark:border-zinc-700" placeholder="New shared collection name" value={colName} onChange={(event) => setColName(event.target.value)} />
              <Btn variant="primary" disabled={busy || !colName.trim()} onClick={() => { if (busy) return; const chosen = colName.trim(); const id = crypto.randomUUID(); void act(async () => { await apiFetch(`/api/account/teams/${team.id}/collections/${id}`, { method: "PUT", body: JSON.stringify({ name: chosen, description: "" }) }); }); setColName(""); }}>Create</Btn>
            </div> : null}
          </div>
        </section>)}
  </div>;
}

function BillingSection() {
  return <Panel className="p-5"><h2 className="text-[15px] font-extrabold">Billing unavailable</h2><p className="mt-2 text-[13px] text-zinc-500">Paid plans and online checkout are not available.</p></Panel>;
}

export function SettingsSection({ profile, onNav }: { profile: Profile | null; onNav: (route: string) => void }) {
  const auth = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [deleteText, setDeleteText] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteSessionChanged, setDeleteSessionChanged] = useState(false);
  const [preferenceMessage, setPreferenceMessage] = useState("");
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const preferenceInFlight = useRef(false);
  const deleteInFlight = useRef(false);
  const deleteScope = useRef<{ active: boolean; id: string } | null>(null);
  useEffect(() => {
    const id = auth.user?.id;
    if (!id) return;
    const scope = { active: true, id };
    deleteScope.current = scope;
    const stop = platform.auth.subscribe(user => {
      if (scope.active && user?.id !== scope.id) { scope.active = false; setDeleteSessionChanged(true); setDeleteBusy(false); setPreferenceBusy(false); }
    });
    return () => { scope.active = false; stop(); };
  }, [auth.user?.id]);
  const deleteAccount = async () => {
    const scope = deleteScope.current;
    if (deleteInFlight.current || deleteText !== "DELETE" || !scope?.active || deleteSessionChanged) return;
    if (!window.confirm(`Permanently delete the signed-in account ${auth.user?.email || scope.id}? This cannot be undone.`)) return;
    const check = () => { if (!scope.active || deleteScope.current !== scope) throw new Error("Account changed. Check the original account before retrying; an earlier request may have completed."); };
    deleteInFlight.current = true; setDeleteBusy(true); setDeleteError("");
    try { await platform.auth.deleteAccount(scope.id, check); onNav("/"); }
    catch (cause) { if (scope.active && deleteScope.current === scope) setDeleteError(`Deletion could not be confirmed. Check the account or contact support before retrying. ${cause instanceof Error ? cause.message : ""}`); }
    finally { deleteInFlight.current = false; if (scope.active && deleteScope.current === scope) setDeleteBusy(false); }
  };
  const [message, setMessage] = useState("");
  const [privacy, setPrivacy] = useState(getPrivacyPreferences);
  const [theme, setTheme] = useState<"light" | "dark" | "system">(profile?.theme ?? "system");
  const [session, setSession] = useState<{ createdAt: string | null; expiresAt: string | null } | null>(null);
  useEffect(() => { void platform.auth.getSession().then(setSession); }, []);
  const [busy, setBusy] = useState(false);
  const changePassword = async () => {
    if (busy) return;
    if (password.length < 10 || password !== confirmPassword) { setMessage("Use at least 10 characters and make both passwords match."); return; }
    setBusy(true);
    try {
      const result = await platform.auth.updatePassword(password);
      setPassword(""); setConfirmPassword("");
      const notice = result.allSessionsRevoked ? "Password updated. Sign in with your new password. Existing access tokens may remain valid until they expire." : "Password updated, but sign-out of other sessions could not be confirmed. Sign in and review your sessions.";
      setAuthNotice(notice);
      onNav("/login");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Password update failed."); }
    finally { setBusy(false); }
  };
  const [portMessage, setPortMessage] = useState("");
  const [portBusy, setPortBusy] = useState(false);
  const portBusyRef = useRef(false);
  const portOwner = useRef<string | null>(auth.user?.id ?? null);
  portOwner.current = auth.user?.id ?? null;
  useEffect(() => { portOwner.current = auth.user?.id ?? null; return () => { portOwner.current = null; }; }, [auth.user?.id]);
  const assertPortOwner = (expected: string | null) => {
    if (!expected || portOwner.current !== expected) throw new Error("Account changed. Verify the account and review the results before retrying.");
  };
  const exportData = async () => {
    if (portBusyRef.current) return;
    portBusyRef.current = true; setPortBusy(true); setPortMessage("");
    const owner = auth.user?.id ?? null;
    try {
      assertPortOwner(owner);
      const [favoriteRows, workflowRows, presetRows, pinnedRows, collectionRows] = await Promise.all([
        platform.favorites.list(), platform.workflows.list(), platform.presets.list(), platform.pinned.list(), platform.collections.list(),
      ]);
      const collectionsWithItems = await Promise.all(collectionRows.map(async (collection) => ({ ...collection, items: await platform.collections.items(collection.id) })));
      assertPortOwner(owner);
      const payload = { format: "devutils-export", version: 1, exportedAt: new Date().toISOString(), favorites: favoriteRows, workflows: workflowRows, presets: presetRows, pinned: pinnedRows, collections: collectionsWithItems };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "devutils-export.json";
      link.click();
      URL.revokeObjectURL(url);
      setPortMessage("Export downloaded as devutils-export.json.");
    } catch (error) { setPortMessage(error instanceof Error ? error.message : "Export failed."); }
    finally { portBusyRef.current = false; setPortBusy(false); }
  };
  const importData = async (file: File | null) => {
    if (!file || portBusyRef.current) return;
    portBusyRef.current = true; setPortBusy(true); setPortMessage("");
    const owner = auth.user?.id ?? null;
    try {
      assertPortOwner(owner);
      if (file.size > 2 * 1024 * 1024) throw new Error("Import file must be 2 MB or smaller.");
      const data = parseAccountExport(await file.text());
      assertPortOwner(owner);
      if (!window.confirm("Import this file? Workflows and presets will be added as new copies; existing collections with the same name will be skipped. This is not transactional and may stop partway through.")) return;
      if (typeof crypto.randomUUID !== "function") throw new Error("Secure ID generation is unavailable in this browser. Import was not started.");
      const counts = await importAccountExport(data, platform, () => assertPortOwner(owner), () => `import-${crypto.randomUUID()}`);
      setPortMessage(`Import complete: ${counts.workflows} workflow copies, ${counts.presets} preset copies, ${counts.favoritesProcessed} favorites and ${counts.pinnedProcessed} pins processed, ${counts.collections} collections and ${counts.items} items added. ${counts.skippedCollections} matching collections skipped.`);
    } catch (error) {
      setPortMessage(error instanceof Error ? error.message : "Import failed. No automatic rollback was performed.");
    } finally { portBusyRef.current = false; setPortBusy(false); }
  };

  const savePreferences = async () => {
    const scope = deleteScope.current;
    if (preferenceInFlight.current || !scope?.active || deleteSessionChanged) return;
    const check = () => { if (!scope.active || deleteScope.current !== scope) throw new Error("Account changed. Check your settings before retrying."); };
    preferenceInFlight.current = true; setPreferenceBusy(true); setPreferenceMessage("");
    const privacySaved = setPrivacyPreferences(privacy);
    const themeSaved = setThemePreference(theme);
    document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches));
    const warnings: string[] = [];
    if (!privacySaved) warnings.push("Privacy preferences could not be saved to browser storage; they apply in this tab only until it closes or reloads.");
    if (!themeSaved) warnings.push("The browser could not persist the theme; its local appearance may reset on reload.");
    try {
      check();
      if (profile && platform.profile) { await platform.profile.saveTheme(theme, scope.id, check); check(); }
      else warnings.push("Account theme was not saved because the profile is unavailable.");
      if (scope.active && deleteScope.current === scope) setPreferenceMessage(warnings.length ? warnings.join(" ") : "Appearance and privacy preferences saved.");
    } catch (cause) {
      if (scope.active && deleteScope.current === scope) setPreferenceMessage([...warnings, `The account theme could not be confirmed. Local changes may already have applied. ${cause instanceof Error ? cause.message : ""}`].join(" "));
    } finally { preferenceInFlight.current = false; if (scope.active && deleteScope.current === scope) setPreferenceBusy(false); }
  };
  return <div className="space-y-4">
    <Panel className="p-5"><h2 className="text-[14px] font-extrabold">Appearance</h2><Field label="Theme" className="mt-3"><Select value={theme} onChange={(event) => setTheme(event.target.value as typeof theme)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></Select></Field></Panel>
    <Panel className="p-5"><div className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-extrabold">Security and sessions</h2><span className={`rounded-full px-2 py-1 text-[10.5px] font-semibold ${auth.user?.emailVerified ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{auth.user?.emailVerified ? "Email verified" : "Verification required"}</span></div>
      {session && <div className="mt-3 grid gap-2 sm:grid-cols-2"><Stat label="Current session started" value={session.createdAt ? new Date(session.createdAt).toLocaleString() : "Unknown"} /><Stat label="Access token expires" value={session.expiresAt ? new Date(session.expiresAt).toLocaleString() : "Managed automatically"} /></div>}
      <div className="mt-3 flex flex-wrap gap-2"><Btn onClick={() => { void auth.signOut("others").then(() => setMessage("Other sessions were signed out. Existing access tokens may remain valid until they expire.")).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not confirm sign-out.")); }}>Revoke other sessions</Btn><Btn variant="danger" onClick={() => { void auth.signOut("global").then(() => onNav("/")).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not confirm sign-out.")); }}>Sign out all devices</Btn></div>
      <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800"><p className="text-[13px] font-bold">Change password</p><div className="mt-2 grid gap-2 sm:grid-cols-2"><TextInput aria-label="New password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password" /><TextInput aria-label="Confirm new password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Confirm password" /></div><Btn className="mt-2" onClick={changePassword} disabled={busy}>{busy ? "Updating…" : "Update password"}</Btn></div>
      {message && <p role="status" className="mt-3 text-[12.5px] text-zinc-700 dark:text-zinc-300">{message}</p>}
    </Panel>
    <Panel className="p-5"><h2 className="text-[14px] font-extrabold">Privacy</h2><p className="mt-1 text-[13px] leading-relaxed text-zinc-500">Account storage can include workflow definitions, preset configuration, IDs and usage counts. Workflow and preset configuration may contain sensitive information; review it before saving or exporting.</p><div className="mt-3 flex flex-wrap gap-2"><Check label="Remember recent tool IDs" checked={privacy.recentHistory} onChange={(value) => setPrivacy({ ...privacy, recentHistory: value })} /><Check label="Allow privacy-safe product analytics if configured" checked={privacy.analytics} onChange={(value) => setPrivacy({ ...privacy, analytics: value })} /></div><p className="mt-2 text-[12px] text-zinc-400">Privacy preferences are stored in this browser. Check any configured analytics provider before sharing sensitive information.</p><Btn className="mt-3" disabled={preferenceBusy || deleteSessionChanged} onClick={() => { void savePreferences(); }}>{preferenceBusy ? "Saving preferences…" : "Save preferences"}</Btn>{deleteSessionChanged && <p role="status" className="mt-2 text-[12px] text-red-700 dark:text-red-300">Your session changed. Reload your account settings before saving again.</p>}{preferenceMessage && <p role="status" className="mt-2 text-[12px] text-zinc-700 dark:text-zinc-300">{preferenceMessage}</p>}<Btn variant="ghost" className="mt-3" onClick={() => { void platform.recentTools.clear().then(() => setMessage("Recent tool IDs cleared.")).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not clear recent tools.")); }}>Clear recent tool IDs</Btn></Panel>
        <Panel className="p-5"><h2 className="text-[14px] font-extrabold">Data portability</h2><p className="mt-1 text-[13px] leading-relaxed text-zinc-500">Export your favorites, workflows, presets, pinned tools and collections as JSON, or import a previous export. Workflow and preset configuration can contain sensitive information; protect the exported file.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Btn disabled={portBusy} onClick={() => { void exportData(); }}><Download size={13} /> {portBusy ? "Working…" : "Export data"}</Btn>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-[13px] font-medium hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900">
          <Upload size={13} /> Import JSON
          <input type="file" accept="application/json" disabled={portBusy} className="hidden" onChange={(event) => { const file = event.target.files?.[0] ?? null; event.target.value = ""; void importData(file); }} />
        </label>
      </div>
      {portMessage && <p role="status" className="mt-3 text-[12.5px] text-zinc-700 dark:text-zinc-300">{portMessage}</p>}
    </Panel>
    <Panel className="border-red-200 p-5 dark:border-red-900"><h2 className="text-[14px] font-extrabold text-red-700 dark:text-red-300">Delete account</h2><p className="mt-1 text-[12.5px] text-zinc-500">Permanently requests deletion of the signed-in account. This cannot be undone; some stored files or backups may require separate removal.</p><Field label="Type DELETE to confirm" className="mt-3"><TextInput value={deleteText} onChange={(event) => setDeleteText(event.target.value)} /></Field><Btn variant="danger" className="mt-2" disabled={deleteText !== "DELETE" || deleteBusy || deleteSessionChanged} onClick={() => { void deleteAccount(); }}>{deleteBusy ? "Deleting…" : "Delete account permanently"}</Btn>{deleteSessionChanged && <p role="alert" className="mt-2 text-[12px] text-red-700 dark:text-red-300">Your session changed. Check the original account before retrying; an earlier request may have completed.</p>}{deleteError && <p role="alert" className="mt-2 text-[12px] text-red-700 dark:text-red-300">{deleteError}</p>}</Panel>
  </div>;
}
/* ---------- Dashboard visual charts (pure CSS, no dependencies) ---------- */

function BarMeter({ label, value, max, tone, hint }: { label: string; value: number; max: number; tone: string; hint?: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">{label}</span>
        <span className="font-mono text-[13px] font-bold tabular-nums">{value.toLocaleString()}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className={cn("h-full rounded-full transition-all duration-700", tone)} style={{ width: `${pct}%` }} />
      </div>
      {hint && <p className="mt-1 text-[10.5px] text-zinc-400">{hint}</p>}
    </div>
  );
}

function DashboardCharts({ favorites, usage, onNav }: { favorites: Favorite[]; usage: UsageSummary; onNav: (route: string) => void }) {
  const counts = { tool: 0, workflow: 0, integration: 0, category: 0 } as Record<string, number>;
  favorites.forEach((favorite) => { counts[favorite.kind] = (counts[favorite.kind] ?? 0) + 1; });
  const kindTotal = favorites.length || 1;
  const kinds = [
    { id: "tool", label: "Tools", tone: "bg-emerald-500" },
    { id: "workflow", label: "Workflows", tone: "bg-sky-500" },
    { id: "integration", label: "Integrations", tone: "bg-violet-500" },
    { id: "category", label: "Categories", tone: "bg-amber-400" },
  ];
  const usageMax = Math.max(usage.toolRuns, usage.workflowRuns, usage.apiRequests, usage.integrationCalls, 1);
  const hasUsage = usage.toolRuns + usage.workflowRuns + usage.apiRequests + usage.integrationCalls > 0;
  const usageItems = [
    { label: "Tool runs", value: usage.toolRuns, tone: "bg-emerald-500", hint: "Executions this month" },
    { label: "Workflow runs", value: usage.workflowRuns, tone: "bg-sky-500" },
    { label: "API requests", value: usage.apiRequests, tone: "bg-violet-500" },
    { label: "Integration calls", value: usage.integrationCalls, tone: "bg-amber-400" },
  ];
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <Panel className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-extrabold">Usage this month</h2>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-zinc-500 dark:bg-zinc-800">since {new Date(usage.periodStart).toLocaleDateString()}</span>
        </div>
        {hasUsage ? (
          <div className="mt-3 space-y-3">{usageItems.map((item) => <BarMeter key={item.label} {...item} max={usageMax} />)}</div>
        ) : <p className="mt-3 rounded-lg border border-dashed border-zinc-300 p-4 text-center text-[12.5px] text-zinc-500 dark:border-zinc-700">No usage recorded yet. Run any tool or workflow and it will appear here.</p>}
      </Panel>
      <Panel className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-extrabold">Favorites mix</h2>
          <button type="button" onClick={() => onNav("/account/favorites")} className="text-[12px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400">View all &rarr;</button>
        </div>
        {favorites.length ? (
          <>
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" role="img" aria-label="Favorites by kind">
              {kinds.map((kind) => counts[kind.id] > 0 && (
                <span key={kind.id} className={kind.tone} style={{ width: `${(counts[kind.id] / kindTotal) * 100}%` }} title={`${kind.label}: ${counts[kind.id]}`} />
              ))}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {kinds.map((kind) => (
                <li key={kind.id} className="flex items-center gap-2 text-[12.5px]">
                  <span className={cn("h-2.5 w-2.5 rounded-sm", kind.tone)} />
                  <span className="text-zinc-600 dark:text-zinc-400">{kind.label}</span>
                  <span className="ml-auto font-mono font-bold tabular-nums">{counts[kind.id]}</span>
                </li>
              ))}
            </ul>
          </>
        ) : <p className="mt-3 rounded-lg border border-dashed border-zinc-300 p-4 text-center text-[12.5px] text-zinc-500 dark:border-zinc-700">Star a tool or workflow to build your mix.</p>}
      </Panel>
    </div>
  );
}
