// Colours of the graph canvas. litegraph draws on a <canvas> and cannot read the MUI theme, so
// these mirror Theme/Theme.ts by hand: keep them in step when the theme changes.

import { LiteGraph, type LGraphCanvas } from "litegraph.js";

export const LOOK = {
  canvasBackground: "#161616",
  nodeBackground: "#242424",
  nodeTitleText: "#ffffff",
  nodeText: "#b3b3b3",
  widgetBackground: "#1a1a1a",
  widgetOutline: "#3a3a3a",
  widgetText: "#ffffff",
  link: "#9e9e9e",
  connectingLink: "#90caf9",
  valueChip: "#333333",
  valueText: "#ffffff",
  /** Title bar per kind of node. */
  title: { dcs: "#1f3a52", gauge: "#1d4a45", maths: "#383838" },
} as const;

/** Applies the look to litegraph's global defaults. */
export const ApplyGlobalLook = (): void => {
  LiteGraph.NODE_TITLE_COLOR = LOOK.nodeTitleText;
  LiteGraph.NODE_DEFAULT_BGCOLOR = LOOK.nodeBackground;
  LiteGraph.NODE_DEFAULT_COLOR = LOOK.title.maths;
  const writable = LiteGraph as unknown as Record<string, string>;
  writable.NODE_TEXT_COLOR = LOOK.nodeText;
  writable.WIDGET_BGCOLOR = LOOK.widgetBackground;
  writable.WIDGET_OUTLINE_COLOR = LOOK.widgetOutline;
  writable.WIDGET_TEXT_COLOR = LOOK.widgetText;
  writable.LINK_COLOR = LOOK.link;
  writable.CONNECTING_LINK_COLOR = LOOK.connectingLink;
};

/** Applies the look to one canvas. */
export const ApplyCanvasLook = (canvas: LGraphCanvas): void => {
  const writable = canvas as unknown as Record<string, unknown>;
  writable.clear_background_color = LOOK.canvasBackground;
  writable.default_link_color = LOOK.link;
  writable.show_info = false;
  canvas.render_canvas_border = false;
};
