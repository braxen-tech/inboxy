"use client";
import { useTranslations } from "next-intl";

import { useState } from "react";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Chip from "@mui/material/Chip";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import { Settings2, X } from "lucide-react";

interface IntegrationCardProps {
  name: string;
  description: string;
  summary: string;
  icon: React.ReactNode;
  status: "active" | "pending";
  /** Not open yet: the card shows t("comingSoon") and does not open the form. */
  comingSoon?: boolean;
  children: React.ReactNode;
}

/** Card that opens a side drawer with the connection form. */
export function IntegrationCard({ name, description, summary, icon, status, comingSoon = false, children }: IntegrationCardProps) {
  const t = useTranslations("integrationCard");
  const [open, setOpen] = useState(false);
  const isActive = status === "active";

  const iconBox = (size: number) => (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        borderRadius: 2,
        border: 1,
        borderColor: "divider",
        bgcolor: "background.default",
        "& svg": { width: 20, height: 20 },
      }}
    >
      {icon}
    </Box>
  );

  return (
    <>
      <Card variant="outlined" sx={comingSoon ? { opacity: 0.6 } : undefined} aria-disabled={comingSoon || undefined}>
        <CardActionArea
          disabled={comingSoon}
          onClick={() => setOpen(true)}
          sx={{ p: 2, display: "flex", alignItems: "flex-start", gap: 1.5 }}
        >
          {iconBox(40)}
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{name}</Typography>
              <Chip
                size="small"
                color={comingSoon ? "default" : isActive ? "success" : "warning"}
                label={comingSoon ? t("comingSoon") : isActive ? "Conectado" : "Pendente"}
                sx={{ height: 20, fontSize: 11 }}
              />
            </Box>
            <Typography noWrap variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              {comingSoon ? t("availableSoon") : summary}
            </Typography>
          </Box>
          {!comingSoon && <Settings2 size={16} style={{ opacity: 0.6, flexShrink: 0 }} />}
        </CardActionArea>
      </Card>

      <Drawer
        anchor="right"
        open={open && !comingSoon}
        onClose={() => setOpen(false)}
        slotProps={{ paper: { sx: { width: { xs: "100%", sm: 480 } } } }}
      >
        <Box sx={{ p: 3 }}>
          <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, mb: 3 }}>
            {iconBox(36)}
            <Box sx={{ flex: 1 }}>
              <Typography variant="h6">{name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {description}
              </Typography>
            </Box>
            <IconButton aria-label="Fechar" onClick={() => setOpen(false)}>
              <X size={18} />
            </IconButton>
          </Box>
          {children}
        </Box>
      </Drawer>
    </>
  );
}
