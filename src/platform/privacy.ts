export type PrivacyPreferences = { analytics: boolean; recentHistory: boolean };
const key = "du:privacy";
// When persistent storage is blocked, respect the user's choice in this tab.
let sessionOverride: PrivacyPreferences | null = null;
export function getPrivacyPreferences(): PrivacyPreferences {
  if (sessionOverride) return { ...sessionOverride };
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<PrivacyPreferences> | null;
    return { analytics: value?.analytics === true, recentHistory: typeof value?.recentHistory === "boolean" ? value.recentHistory : true };
  } catch { return { analytics: false, recentHistory: true }; }
}
export function setPrivacyPreferences(value: PrivacyPreferences): boolean {
  const normalized = { analytics: value.analytics === true, recentHistory: value.recentHistory === true };
  try { localStorage.setItem(key, JSON.stringify(normalized)); sessionOverride = null; return true; }
  catch { sessionOverride = normalized; return false; }
}
