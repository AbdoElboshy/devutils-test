import type { AuthProvider, Unsubscribe } from "./contracts";
import type { AccountSession, User } from "./models";
import { apiFetch } from "./http";

function unavailable(): never {
  throw new Error("Accounts are not configured for this deployment. Public tools remain fully available.");
}

export class AnonymousAuthProvider implements AuthProvider {
  readonly enabled = false;
  async getUser(): Promise<User | null> { return null; }
  async getSession(): Promise<AccountSession | null> { return null; }
  async signUp(_input: { name: string; email: string; password: string; emailRedirectTo: string }): Promise<{ user: User | null; verificationRequired: boolean }> { return unavailable(); }
  async signInWithPassword(_input: { email: string; password: string; remember: boolean }): Promise<User> { return unavailable(); }
  async signOut(_scope?: "local" | "global" | "others"): Promise<void> { /* no anonymous session */ }
  async requestPasswordReset(_email: string, _redirectTo: string): Promise<void> { return unavailable(); }
  async updatePassword(_password: string): Promise<{ allSessionsRevoked: boolean }> { return unavailable(); }
  async updateEmail(_email: string): Promise<void> { return unavailable(); }
  async updateProfileMetadata(_input: { displayName: string; avatarUrl?: string }): Promise<void> { return unavailable(); }
  async resendVerification(_email: string, _redirectTo: string): Promise<void> { return unavailable(); }
  async deleteAccount(): Promise<void> { return unavailable(); }
  subscribe(listener: (user: User | null) => void): Unsubscribe { listener(null); return () => undefined; }
}

export class HttpAuthProvider implements AuthProvider {
  readonly enabled = true;
  private listeners = new Set<(user: User | null) => void>();
  private revision = 0;
  private channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("devutils-auth") : null;

  constructor() {
    this.channel?.addEventListener("message", () => { void this.refreshListeners(true); });
  }
  private emit(user: User | null) {
    this.revision++;
    this.userRequest = null;
    this.listeners.forEach((listener) => listener(user));
  }
  private async refreshListeners(clearOnError: boolean) {
    const revision = this.revision;
    try {
      const user = await this.getUser();
      if (revision === this.revision) this.emit(user);
    } catch {
      if (clearOnError && revision === this.revision) this.emit(null);
    }
  }
  private changed() { this.channel?.postMessage("changed"); }
  private userRequest: Promise<User | null> | null = null;

  async getUser(): Promise<User | null> {
    if (this.userRequest) return this.userRequest;

    const request = apiFetch<{ user: User | null }>(
      "/api/auth/me"
    ).then((result) => result.user);

    this.userRequest = request;
    try {
      return await request;
    } finally {
      if (this.userRequest === request) this.userRequest = null;
    }
  }
  async getSession(): Promise<AccountSession | null> { try { return await apiFetch<AccountSession>("/api/auth/session"); } catch { return null; } }
  async signUp(input: { name: string; email: string; password: string; emailRedirectTo: string }): Promise<{ user: User | null; verificationRequired: boolean }> {
    const result = await apiFetch<{ user: User | null; verificationRequired: boolean }>("/api/auth/signup", { method: "POST", body: JSON.stringify({ name: input.name, email: input.email, password: input.password }) });
    // A returned user is not a session: email confirmation may still be required.
    if (!result.verificationRequired) {
      if (!result.user) throw new Error("Account session could not be confirmed. Please sign in.");
      this.emit(result.user); this.changed();
    }
    return { user: result.user, verificationRequired: result.verificationRequired };
  }
  async signInWithPassword(input: { email: string; password: string; remember: boolean }): Promise<User> { const result = await apiFetch<{ user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify(input) }); this.emit(result.user); this.changed(); return result.user; }
  async signOut(scope: "local" | "global" | "others" = "local"): Promise<void> { await apiFetch("/api/auth/logout", { method: "POST", body: JSON.stringify({ scope }) }); if (scope !== "others") this.emit(null); this.changed(); }
  async requestPasswordReset(email: string, _redirectTo: string): Promise<void> { await apiFetch("/api/auth/forgot", { method: "POST", body: JSON.stringify({ email }) }); }
  async updatePassword(password: string): Promise<{ allSessionsRevoked: boolean }> { const result = await apiFetch<{ allSessionsRevoked?: boolean }>("/api/auth/password", { method: "POST", body: JSON.stringify({ password }) }); this.emit(null); this.changed(); return { allSessionsRevoked: result.allSessionsRevoked === true }; }
  async updateEmail(email: string, beforeSend?: () => void): Promise<void> { await apiFetch("/api/auth/email", { method: "POST", body: JSON.stringify({ email }) }, beforeSend); beforeSend?.(); }
  async updateProfileMetadata(input: { displayName: string; avatarUrl?: string }, beforeSend?: () => void): Promise<void> { await apiFetch("/api/auth/metadata", { method: "POST", body: JSON.stringify(input) }, beforeSend); beforeSend?.(); void this.refreshListeners(false); this.changed(); }
  async resendVerification(email: string, _redirectTo: string): Promise<void> { await apiFetch("/api/auth/resend", { method: "POST", body: JSON.stringify({ email }) }); }
  async deleteAccount(expectedUserId: string, beforeSend?: () => void): Promise<void> { await apiFetch("/api/account", { method: "DELETE", body: JSON.stringify({ expectedUserId }) }, beforeSend); beforeSend?.(); this.emit(null); this.changed(); }
  subscribe(listener: (user: User | null) => void): Unsubscribe {
    this.listeners.add(listener);
    let active = true;
    const refresh = async () => {
      const revision = this.revision;
      try {
        const user = await this.getUser();
        if (active && revision === this.revision) listener(user);
      } catch {
        if (active && revision === this.revision) listener(null);
      }
    };
    void refresh();
    const focus = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", focus);
    return () => { active = false; this.listeners.delete(listener); document.removeEventListener("visibilitychange", focus); };
  }
}