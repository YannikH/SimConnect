// The app window the page draws its own title bar for: what the host reports about it and what
// the page can ask of it.

import * as z from "zod";

/** Sent by the host on PageLoaded and whenever the window is maximized or restored. */
export const WindowStateSchema = z.object({ maximized: z.boolean() });
export type WindowState = z.infer<typeof WindowStateSchema>;

/** What the title bar's buttons ask the host to do. */
export type WindowCommand = "minimize" | "toggleMaximize" | "close";
