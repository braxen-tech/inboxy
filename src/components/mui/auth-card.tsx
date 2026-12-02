"use client";

import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { MarketingHeader } from "@/components/marketing/marketing-header";

/** Centered card used by login, password recovery and similar auth screens. */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Box sx={{ display: "flex", minHeight: "100vh", flexDirection: "column", bgcolor: "background.default" }}>
      <MarketingHeader showAuthButton={false} />
      <Box sx={{ flex: 1, display: "grid", placeItems: "center", p: 2 }}>
        <Paper
          variant="outlined"
          sx={{ width: "100%", maxWidth: 400, p: { xs: 3, sm: 4 }, boxShadow: "0 1px 0 rgba(14,14,16,.06), 0 14px 36px rgba(14,14,16,.10)" }}
        >
          <Typography variant="h5" sx={{ mb: description ? 0.5 : 3 }}>
            {title}
          </Typography>
          {description && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              {description}
            </Typography>
          )}
          {children}
        </Paper>
      </Box>
    </Box>
  );
}
