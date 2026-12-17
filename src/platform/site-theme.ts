// Aurora is the only supported site theme. Ignore legacy preview settings.
export function applySiteTheme() {
  document.documentElement.dataset.siteTheme = "aurora";
  try { sessionStorage.removeItem("du:site-theme-preview"); } catch { /* storage disabled */ }
}
