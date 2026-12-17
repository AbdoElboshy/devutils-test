import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { applySiteTheme, refreshSiteTheme } from "./platform/site-theme";

applySiteTheme();
void refreshSiteTheme();
window.setInterval(() => void refreshSiteTheme(), 30_000);
import { PlatformAuthProvider } from "./platform/auth-context";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PlatformAuthProvider><App /></PlatformAuthProvider>
  </StrictMode>
);
