// The app's MUI theme: dark, with component defaults so screens don't size or style controls one
// by one. Colours and type come from here; components use palette keys and typography variants.
// Adapters/Litegraph/Look.ts mirrors these colours for the graph canvas.

import { createTheme } from "@mui/material/styles";

declare module "@mui/material/styles" {
  interface TypographyVariants {
    mono: React.CSSProperties;
  }
  interface TypographyVariantsOptions {
    mono?: React.CSSProperties;
  }
  interface Palette {
    surface: { ground: string; panel: string; raised: string; canvas: string };
  }
  interface PaletteOptions {
    surface?: { ground: string; panel: string; raised: string; canvas: string };
  }
}

declare module "@mui/material/Typography" {
  interface TypographyPropsVariantOverrides {
    mono: true;
  }
}

const MONO = "'Roboto Mono', Consolas, 'Cascadia Mono', monospace";

export const theme = createTheme({
  palette: {
    mode: "dark",
    background: { default: "#121212", paper: "#1e1e1e" },
    surface: { ground: "#121212", panel: "#1a1a1a", raised: "#242424", canvas: "#161616" },
    divider: "rgba(255, 255, 255, 0.12)",
  },
  typography: {
    fontFamily: "Roboto, 'Segoe UI', system-ui, sans-serif",
    h1: { fontSize: "1.5rem", fontWeight: 400 },
    h2: { fontSize: "1rem", fontWeight: 500 },
    h3: { fontSize: "0.9375rem", fontWeight: 500 },
    mono: { fontFamily: MONO, fontSize: "0.8125rem" },
  },
  components: {
    MuiButton: { defaultProps: { size: "small", disableElevation: true } },
    MuiIconButton: { defaultProps: { size: "small" } },
    MuiTextField: { defaultProps: { size: "small" } },
    MuiSelect: { defaultProps: { size: "small" } },
    MuiCard: { defaultProps: { variant: "outlined" } },
    MuiCardContent: { styleOverrides: { root: { "&:last-child": { paddingBottom: 16 } } } },
    MuiTooltip: { defaultProps: { arrow: true } },
    MuiTypography: { defaultProps: { variantMapping: { mono: "span" } } },
  },
});
