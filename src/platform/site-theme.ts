export type SiteTheme = "original" | "aurora";
const previewKey = "du:site-theme-preview";
let published: SiteTheme = "original";
export function applySiteTheme() {
  let preview: string | null = null;
  try { preview = sessionStorage.getItem(previewKey); } catch { /* storage disabled */ }
  document.documentElement.dataset.siteTheme = preview === "aurora" || preview === "original" ? preview : published;
  window.dispatchEvent(new Event("du:site-theme-change"));
}
export function previewSiteTheme(theme: SiteTheme | null) {
  try { if (theme) sessionStorage.setItem(previewKey, theme); else sessionStorage.removeItem(previewKey); } catch { /* storage disabled */ }
  applySiteTheme();
}
export function setPublishedTheme(theme: SiteTheme) { published = theme; applySiteTheme(); }
export async function refreshSiteTheme() {
  try {
    const res = await fetch("/api/site-theme", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json() as { theme?: string };
    if (data.theme === "original" || data.theme === "aurora") setPublishedTheme(data.theme);
  } catch { /* keep current theme on network errors */ }
}
