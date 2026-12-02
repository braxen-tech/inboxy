import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { SignOutButton } from "@/components/sign-out-button";

/** Shown instead of the dashboard when the platform admin suspended the company. */
export function SuspendedNotice({ orgName }: { orgName: string }) {
  return (
    <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", px: 2 }}>
      <Box sx={{ maxWidth: 420, textAlign: "center" }}>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          Acesso suspenso
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          O acesso da empresa <strong>{orgName}</strong> ao Inboxy está suspenso e o atendimento automático está pausado.
          Fale com o suporte da Inboxy para reativar.
        </Typography>
        <SignOutButton variant="outline">Sair</SignOutButton>
      </Box>
    </Box>
  );
}
