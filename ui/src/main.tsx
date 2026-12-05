// Composition root: builds the adapters, then the services over them, then renders the app.
// The host adapter comes first so every host callback exists before the host is told the page
// has loaded (StartServices sends PageLoaded last).

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import { BrowserGamepadAdapter } from "./Adapters/Browser/BrowserGamepadAdapter";
import { LitegraphEngineAdapter } from "./Adapters/Litegraph/LitegraphEngineAdapter";
import { LocalBiosConfigCacheAdapter } from "./Adapters/Local/LocalBiosConfigCacheAdapter";
import { LocalInstrumentSettingsAdapter } from "./Adapters/Local/LocalInstrumentSettingsAdapter";
import { WebViewHostAdapter } from "./Adapters/WebView/WebViewHostAdapter";
import AppShell from "./Pages/AppShell";
import { StartServices } from "./Services/AppServices";
import ServicesProvider from "./State/ServicesProvider";
import { theme } from "./Theme/Theme";
import "./index.css";

const services = StartServices({
  host: new WebViewHostAdapter(),
  engine: new LitegraphEngineAdapter(),
  biosConfigCache: new LocalBiosConfigCacheAdapter(),
  instrumentSettings: new LocalInstrumentSettingsAdapter(),
  gamepads: new BrowserGamepadAdapter(),
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ServicesProvider services={services}>
        <AppShell />
      </ServicesProvider>
    </ThemeProvider>
  </StrictMode>,
);
