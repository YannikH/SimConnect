// The navigation rail on the left: one button per page, icon over label.

import { Box, ButtonBase, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import SpeedIcon from "@mui/icons-material/Speed";
import UsbIcon from "@mui/icons-material/Usb";
import SportsEsportsOutlinedIcon from "@mui/icons-material/SportsEsportsOutlined";
import ListAltIcon from "@mui/icons-material/ListAlt";
import type { SvgIconComponent } from "@mui/icons-material";
import { PAGES, type PageId } from "../../Navigation/Pages";

const ICONS: Record<PageId, SvgIconComponent> = {
  graphs: AccountTreeOutlinedIcon,
  gauges: SpeedIcon,
  dcsbios: UsbIcon,
  gamepads: SportsEsportsOutlinedIcon,
  log: ListAltIcon,
};

type Props = { active: PageId; onNavigate: (page: PageId) => void };

export default function NavRail({ active, onNavigate }: Props) {
  return (
    <Box
      component="nav"
      aria-label="Main"
      sx={{
        width: 84,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        gap: 0.5,
        py: 1,
        bgcolor: "background.paper",
        borderRight: 1,
        borderColor: "divider",
      }}
    >
      {PAGES.map((page) => {
        const Icon = ICONS[page.id];
        const selected = page.id === active;
        return (
          <ButtonBase
            key={page.id}
            aria-current={selected ? "page" : undefined}
            onClick={() => onNavigate(page.id)}
            sx={{ flexDirection: "column", gap: 0.5, py: 1, color: selected ? "primary.main" : "text.secondary" }}
          >
            <Box
              sx={{
                width: 56,
                height: 32,
                borderRadius: 4,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: (t) => (selected ? alpha(t.palette.primary.main, 0.16) : "transparent"),
              }}
            >
              <Icon fontSize="small" />
            </Box>
            <Typography variant="caption" sx={{ fontWeight: selected ? 500 : 400 }}>
              {page.label}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
}
