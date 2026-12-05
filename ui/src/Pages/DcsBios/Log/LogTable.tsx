// The DCS-BIOS log rows as a virtual list: only the rows in view are drawn, so tens of thousands of
// rows stay fast. Click a row to select it (its time can then be used as a replay bound).

import { useLayoutEffect, useRef, useState } from "react";
import { Box, Typography } from "@mui/material";
import { alpha, type Theme } from "@mui/material/styles";
import { LogKindLabel } from "../../../Core/DcsBiosLog";
import type { DcsBiosLogEntry } from "../../../Schema";

const ROW_HEIGHT = 26;
const OVERSCAN = 20;
const COLUMNS = "72px 96px 72px 120px 92px minmax(140px, 1.2fr) minmax(100px, 0.8fr) minmax(200px, 2fr)";
const HEADERS = ["Time (s)", "Clock", "Capture t", "Device", "Direction", "Control", "Value", "Details"];
// In a narrow side panel: clock, capture time and direction move into the row tooltip (direction
// still shows as the row colour).
const COMPACT_BELOW = 900;
const COMPACT_COLUMNS = "64px 96px minmax(110px, 1fr) minmax(70px, 0.6fr) minmax(120px, 1.4fr)";
const COMPACT_HEADERS = ["Time (s)", "Device", "Control", "Value", "Details"];

type Props = {
  rows: DcsBiosLogEntry[];
  follow: boolean;
  onStopFollowing: () => void;
  selectedId: number | undefined;
  onSelect: (row: DcsBiosLogEntry) => void;
  /** Device id to the name shown for it. */
  names: Record<string, string>;
};

const rowBackground = (row: DcsBiosLogEntry, selected: boolean) => (t: Theme) =>
  selected
    ? alpha(t.palette.primary.main, 0.24)
    : row.alert
      ? alpha(t.palette.error.main, 0.22)
      : row.kind === "event" || row.kind === "info"
        ? alpha(t.palette.warning.main, 0.1)
        : row.kind === "dev"
          ? alpha(t.palette.info.main, 0.1)
          : "transparent";

export default function LogTable({ rows, follow, onStopFollowing, selectedId, onSelect, names }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  const [width, setWidth] = useState(1200);
  const programmatic = useRef(false);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setHeight(el.clientHeight);
      setWidth(el.clientWidth);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!follow || !el) return;
    programmatic.current = true;
    el.scrollTop = el.scrollHeight;
  }, [rows, follow]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    if (programmatic.current) {
      programmatic.current = false;
      return;
    }
    if (follow && el.scrollTop + el.clientHeight < el.scrollHeight - ROW_HEIGHT * 2) onStopFollowing();
  };

  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN);
  const visible = rows.slice(first, last);
  const compact = width < COMPACT_BELOW;
  const columns = compact ? COMPACT_COLUMNS : COLUMNS;

  return (
    <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", border: 1, borderColor: "divider", borderRadius: 1, bgcolor: "background.paper" }}>
      <Box role="row" sx={{ display: "grid", gridTemplateColumns: columns, columnGap: 1, px: 1, py: 0.75, borderBottom: 1, borderColor: "divider" }}>
        {(compact ? COMPACT_HEADERS : HEADERS).map((h) => (
          <Typography key={h} role="columnheader" variant="caption" color="text.secondary" sx={{ fontWeight: 500 }}>
            {h}
          </Typography>
        ))}
      </Box>
      <Box ref={scroller} onScroll={onScroll} role="grid" aria-label="DCS-BIOS log" aria-rowcount={rows.length} sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        <Box sx={{ height: rows.length * ROW_HEIGHT, position: "relative" }}>
          {visible.map((row, i) => (
            <Box
              key={row.id}
              role="row"
              aria-selected={row.id === selectedId}
              onClick={() => onSelect(row)}
              title={compact ? `${row.clock} · ${LogKindLabel(row.kind)}${row.srcT !== null ? ` · capture t=${row.srcT.toFixed(3)}` : ""}` : undefined}
              sx={{
                position: "absolute",
                top: (first + i) * ROW_HEIGHT,
                left: 0,
                right: 0,
                height: ROW_HEIGHT,
                display: "grid",
                gridTemplateColumns: columns,
                columnGap: 1,
                alignItems: "center",
                px: 1,
                cursor: "pointer",
                bgcolor: rowBackground(row, row.id === selectedId),
                color: row.alert ? "error.light" : "text.primary",
                "& > *": { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
              }}
            >
              <Typography variant="mono" sx={{ textAlign: "right" }}>{row.t.toFixed(3)}</Typography>
              {!compact && <Typography variant="mono" color="text.secondary">{row.clock}</Typography>}
              {!compact && <Typography variant="mono" color="text.secondary" sx={{ textAlign: "right" }}>{row.srcT?.toFixed(3) ?? ""}</Typography>}
              <Typography variant="mono" title={names[row.device] ?? row.device}>{names[row.device] ?? row.device}</Typography>
              {!compact && <Typography variant="caption">{LogKindLabel(row.kind)}</Typography>}
              <Typography variant="mono" title={row.item}>{row.item}</Typography>
              <Typography variant="mono" title={row.value}>{row.value}</Typography>
              <Typography variant="body2" title={row.detail}>{row.detail}</Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
