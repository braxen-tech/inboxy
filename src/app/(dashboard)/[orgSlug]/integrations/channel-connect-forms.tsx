"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { Check, Copy } from "lucide-react";
import {
  connectMetaMessagingAction,
  connectTelegramAction,
  connectWhatsAppAction,
  disconnectChannelAction,
  type DisconnectableChannel,
} from "./channel-actions";

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <TextField
      label={label}
      value={value}
      size="small"
      fullWidth
      slotProps={{
        input: {
          readOnly: true,
          endAdornment: (
            <InputAdornment position="end">
              <Tooltip title={copied ? "Copiado" : "Copiar"}>
                <IconButton
                  size="small"
                  aria-label={`Copiar ${label}`}
                  onClick={async () => {
                    await navigator.clipboard.writeText(value);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                </IconButton>
              </Tooltip>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

function DisconnectButton({ orgSlug, channel }: { orgSlug: string; channel: DisconnectableChannel }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <Stack spacing={1}>
      <Button
        color="error"
        variant="outlined"
        disabled={pending}
        onClick={() =>
          start(async () => {
            if (!window.confirm("Desconectar este canal? O agente de IA para de responder por ele.")) return;
            const res = await disconnectChannelAction(orgSlug, channel);
            if ("error" in res) setError(res.error ?? "Erro ao desconectar.");
            else router.refresh();
          })
        }
      >
        {pending ? "Desconectando…" : "Desconectar"}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}

export interface WhatsAppConnectFormProps {
  orgSlug: string;
  isConnected: boolean;
  displayPhoneNumber: string | null;
  savedPhoneNumberId: string;
  savedWabaId: string;
  webhookUrl: string | null;
  verifyToken: string | null;
  lastError?: string | null;
}

const WHATSAPP_STEPS = [
  "Em business.facebook.com, crie (ou use) o seu Portfólio empresarial e, se possível, verifique a empresa.",
  "Em developers.facebook.com, crie um app do tipo Empresa e adicione o produto WhatsApp.",
  "Em WhatsApp → Configuração da API, adicione o número real da empresa (o número de teste da Meta não serve para clientes) e cadastre uma forma de pagamento na conta do WhatsApp Business.",
  "No Gerenciador de Negócios → Usuários do sistema, crie um usuário Admin, dê acesso ao app e à conta do WhatsApp e gere um token sem validade com as permissões whatsapp_business_messaging e whatsapp_business_management. O token temporário do painel vence em 24 horas.",
  "Cole abaixo o Phone number ID, o ID da conta do WhatsApp Business, o token e a chave secreta do app (Configurações do app → Básico).",
  "Depois de conectar, configure o webhook com os dois valores que aparecem aqui e assine o campo messages.",
  "Publique o app (modo Ativo). A Meta pede a URL da política de privacidade da sua empresa. Em modo de desenvolvimento, mensagens de clientes reais podem não chegar.",
];

function WhatsAppGuide() {
  return (
    <Box component="details" sx={{ "& summary": { cursor: "pointer", fontWeight: 500, fontSize: 14 } }}>
      <summary>Passo a passo para conectar</summary>
      <Box component="ol" sx={{ pl: 2.5, mt: 1, mb: 0, "& li": { mb: 0.75 } }}>
        {WHATSAPP_STEPS.map((step) => (
          <Typography key={step} component="li" variant="body2" color="text.secondary">
            {step}
          </Typography>
        ))}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        Guia oficial:{" "}
        <a href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started" target="_blank" rel="noreferrer">
          WhatsApp Cloud API
        </a>
        .
      </Typography>
    </Box>
  );
}

export function WhatsAppConnectForm(props: WhatsAppConnectFormProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    phoneNumberId: props.savedPhoneNumberId,
    wabaId: props.savedWabaId,
    accessToken: "",
    appSecret: "",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Stack spacing={2.5}>
      {props.isConnected && (
        <Alert severity="success">
          Conectado{props.displayPhoneNumber ? ` ao número ${props.displayPhoneNumber}` : ""}. O agente de IA já responde por este número.
        </Alert>
      )}
      {!props.isConnected && props.lastError && <Alert severity="error">{props.lastError}</Alert>}
      {!props.isConnected && <WhatsAppGuide />}

      {props.webhookUrl && props.verifyToken && (
        <Stack spacing={1.5}>
          <Typography variant="subtitle2">Webhook no app da Meta</Typography>
          <Typography variant="body2" color="text.secondary">
            No painel do seu app em developers.facebook.com, abra WhatsApp → Configuração → Webhook, cole os dois
            valores abaixo e assine o campo <b>messages</b>.
          </Typography>
          <CopyField label="URL de callback" value={props.webhookUrl} />
          <CopyField label="Token de verificação" value={props.verifyToken} />
        </Stack>
      )}

      <Box
        component="form"
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await connectWhatsAppAction({ orgSlug: props.orgSlug, ...form });
            if ("error" in res) setError(res.error ?? "Erro ao conectar.");
            else {
              setForm((f) => ({ ...f, accessToken: "", appSecret: "" }));
              router.refresh();
            }
          });
        }}
      >
        <Stack spacing={2}>
          <Typography variant="subtitle2">{props.isConnected ? "Atualizar credenciais" : "Credenciais da Meta"}</Typography>
          <TextField label="Phone number ID" required size="small" value={form.phoneNumberId} onChange={set("phoneNumberId")} />
          <TextField
            label="WhatsApp Business Account ID"
            size="small"
            helperText="Opcional. Com ele inscrevemos o app na sua conta automaticamente."
            value={form.wabaId}
            onChange={set("wabaId")}
          />
          <TextField
            label="Token de acesso permanente"
            required
            size="small"
            type="password"
            autoComplete="off"
            helperText="Gere um token de usuário do sistema com as permissões whatsapp_business_messaging e whatsapp_business_management."
            value={form.accessToken}
            onChange={set("accessToken")}
          />
          <TextField
            label="Chave secreta do app"
            required
            size="small"
            type="password"
            autoComplete="off"
            helperText="Configurações do app → Básico → Chave secreta do app. Usada para validar os webhooks."
            value={form.appSecret}
            onChange={set("appSecret")}
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" disabled={pending}>
            {pending ? "Validando…" : props.isConnected ? "Salvar" : "Conectar WhatsApp"}
          </Button>
        </Stack>
      </Box>

      {props.isConnected && <DisconnectButton orgSlug={props.orgSlug} channel="whatsapp_cloud" />}
    </Stack>
  );
}

export interface TelegramConnectFormProps {
  orgSlug: string;
  isConnected: boolean;
  botUsername: string | null;
  lastError: string | null;
}

export function TelegramConnectForm({ orgSlug, isConnected, botUsername, lastError }: TelegramConnectFormProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [botToken, setBotToken] = useState("");

  return (
    <Stack spacing={2.5}>
      {isConnected && (
        <Alert severity="success">
          Conectado{botUsername ? (
            <>
              {" "}ao bot{" "}
              <a href={`https://t.me/${botUsername}`} target="_blank" rel="noopener noreferrer">@{botUsername}</a>
            </>
          ) : ""}. O agente de IA já responde por ele.
        </Alert>
      )}
      {!isConnected && lastError && <Alert severity="warning">Última tentativa falhou: {lastError}</Alert>}

      <Typography variant="body2" color="text.secondary">
        No Telegram, fale com <b>@BotFather</b>, envie <code>/newbot</code>, escolha nome e usuário e copie o token que ele
        devolver. A gente registra o webhook sozinho.
      </Typography>

      <Box
        component="form"
        onSubmit={(e: React.FormEvent) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await connectTelegramAction({ orgSlug, botToken });
            if ("error" in res) setError(res.error ?? "Erro ao conectar.");
            else {
              setBotToken("");
              router.refresh();
            }
          });
        }}
      >
        <Stack spacing={2}>
          <TextField
            label="Token do bot"
            required
            size="small"
            type="password"
            autoComplete="off"
            placeholder="123456789:AA…"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" disabled={pending}>
            {pending ? "Conectando…" : isConnected ? "Trocar bot" : "Conectar Telegram"}
          </Button>
        </Stack>
      </Box>

      {isConnected && <DisconnectButton orgSlug={orgSlug} channel="telegram" />}
    </Stack>
  );
}

const META_HELP = {
  instagram: {
    label: "Instagram",
    tokenLabel: "Token de acesso do Instagram",
    tokenHelp:
      "No app da Meta: Instagram → Configuração da API com login do Instagram → Gerar token, para a conta profissional que vai atender.",
    steps: [
      "Use uma conta do Instagram profissional (Empresa ou Criador de conteúdo).",
      "Em developers.facebook.com, crie um app do tipo Empresa e adicione o produto Instagram.",
      "Em Instagram → Configuração da API com login do Instagram, adicione a sua conta e gere o token.",
      "Cole abaixo o token e a chave secreta do app. Depois, configure o webhook com os dois valores que vão aparecer.",
    ],
    webhookWhere: "Instagram → Configuração da API com login do Instagram → Configurar webhooks",
    connectedAs: "à conta",
  },
  messenger: {
    label: "Messenger",
    tokenLabel: "Token de acesso da Página",
    tokenHelp:
      "Token de Página com as permissões pages_messaging e pages_manage_metadata. Um token de usuário do sistema (Meta Business) não expira.",
    steps: [
      "Tenha uma Página do Facebook e acesso de administrador a ela.",
      "Em developers.facebook.com, crie um app do tipo Empresa e adicione o produto Messenger.",
      "Em Messenger → Configurações da API, conecte a Página e gere o token de acesso dela.",
      "Cole abaixo o token e a chave secreta do app. Depois, configure o webhook com os dois valores que vão aparecer.",
    ],
    webhookWhere: "Messenger → Configurações da API → Webhooks",
    connectedAs: "à Página",
  },
} as const;

export interface MetaMessagingConnectFormProps {
  orgSlug: string;
  channel: "instagram" | "messenger";
  isConnected: boolean;
  accountName: string | null;
  webhookUrl: string | null;
  verifyToken: string | null;
}

/** Instagram Direct and Messenger: the business pastes its own Meta app credentials, like WhatsApp. */
export function MetaMessagingConnectForm(props: MetaMessagingConnectFormProps) {
  const help = META_HELP[props.channel];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [form, setForm] = useState({ accessToken: "", appSecret: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Stack spacing={2.5}>
      {props.isConnected && (
        <Alert severity="success">
          Conectado{props.accountName ? ` ${help.connectedAs} ${props.accountName}` : ""}. O agente de IA já responde as mensagens
          diretas por aqui.
        </Alert>
      )}

      {props.webhookUrl && props.verifyToken && (
        <Stack spacing={1.5}>
          <Typography variant="subtitle2">Webhook no app da Meta</Typography>
          <Typography variant="body2" color="text.secondary">
            No painel do seu app, abra {help.webhookWhere}, cole os dois valores abaixo e assine o campo <b>messages</b>.
          </Typography>
          <CopyField label="URL de callback" value={props.webhookUrl} />
          <CopyField label="Token de verificação" value={props.verifyToken} />
          <Typography variant="caption" color="text.secondary">
            A IA só responde dentro de 24h após a última mensagem do cliente, regra da Meta para mensagens diretas.
          </Typography>
        </Stack>
      )}

      {(!props.isConnected || replacing) && (
        <Box
          component="form"
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault();
            setError(null);
            setNotice(null);
            start(async () => {
              const res = await connectMetaMessagingAction({ orgSlug: props.orgSlug, channel: props.channel, ...form });
              if ("error" in res) return setError(res.error ?? "Erro ao conectar.");
              setForm({ accessToken: "", appSecret: "" });
              setReplacing(false);
              if (!res.subscribed) {
                setNotice("Conectado. A Meta não deixou ativar as mensagens automaticamente: assine o campo messages no webhook do app.");
              }
              router.refresh();
            });
          }}
        >
          <Stack spacing={2}>
            <Stack component="ol" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
              {help.steps.map((step) => (
                <Typography key={step} component="li" variant="body2" color="text.secondary">
                  {step}
                </Typography>
              ))}
            </Stack>
            <TextField
              label={help.tokenLabel}
              required
              size="small"
              type="password"
              autoComplete="off"
              helperText={help.tokenHelp}
              value={form.accessToken}
              onChange={set("accessToken")}
            />
            <TextField
              label="Chave secreta do app"
              required
              size="small"
              type="password"
              autoComplete="off"
              helperText="Configurações do app → Básico → Chave secreta do app. Usada para validar os webhooks."
              value={form.appSecret}
              onChange={set("appSecret")}
            />
            <Button type="submit" variant="contained" disabled={pending}>
              {pending ? "Validando…" : props.isConnected ? "Salvar" : `Conectar ${help.label}`}
            </Button>
          </Stack>
        </Box>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="info">{notice}</Alert>}

      {props.isConnected && (
        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
          <Button size="small" onClick={() => setReplacing((v) => !v)} disabled={pending}>
            {replacing ? "Cancelar troca" : "Trocar credenciais"}
          </Button>
          <Box sx={{ flex: 1 }} />
          <DisconnectButton orgSlug={props.orgSlug} channel={props.channel} />
        </Stack>
      )}
    </Stack>
  );
}

const GMAIL_RESULT: Record<string, { severity: "success" | "error" | "warning"; text: string }> = {
  connected: { severity: "success", text: "Gmail conectado. A IA já responde os e-mails que chegarem na caixa de entrada." },
  denied: { severity: "warning", text: "A conexão foi cancelada no Google." },
  missing_scope: {
    severity: "error",
    text: "Faltou autorizar ler e enviar e-mails. Conecte de novo e deixe as duas permissões marcadas.",
  },
  no_refresh_token: { severity: "error", text: "O Google não devolveu o acesso permanente. Tente conectar de novo." },
  not_configured: { severity: "error", text: "O e-mail ainda não está disponível nesta instalação do Inboxy." },
  watch_failed: { severity: "error", text: "Conectamos o Gmail, mas o Google recusou o aviso de novos e-mails. Tente de novo em alguns minutos." },
  failed: { severity: "error", text: "Não foi possível conectar o Gmail. Tente de novo." },
  forbidden: { severity: "error", text: "Só administradores da empresa podem conectar o Gmail." },
  invalid_state: { severity: "error", text: "A conexão expirou. Clique em Conectar Gmail de novo." },
  locked: { severity: "warning", text: "Escreva as instruções da IA antes de conectar um canal." },
};

export interface GmailConnectFormProps {
  orgSlug: string;
  isConnected: boolean;
  emailAddress: string | null;
  lastError: string | null;
  /** `?gmail=` result after Google's consent screen. */
  result: string | null;
}

/** Gmail: "Login com Google". The AI answers new INBOX mail from the business's own address, in the same thread. */
export function GmailConnectForm({ orgSlug, isConnected, emailAddress, lastError, result }: GmailConnectFormProps) {
  const notice = result ? GMAIL_RESULT[result] : null;
  return (
    <Stack spacing={2}>
      {notice && <Alert severity={notice.severity}>{notice.text}</Alert>}
      {isConnected && !notice && (
        <Alert severity="success">
          Conectado a <b>{emailAddress}</b>. A IA responde os e-mails novos da caixa de entrada, na mesma conversa.
        </Alert>
      )}
      {!isConnected && lastError && <Alert severity="warning">{lastError}</Alert>}

      <Typography variant="body2" color="text.secondary">
        Entre com a conta Google da empresa (Gmail ou Google Workspace). A IA lê só os e-mails novos que chegam na caixa
        de entrada e responde do seu próprio endereço. Newsletters, promoções, notificações automáticas e mensagens de
        &quot;não responda&quot; são ignoradas. Todas as conversas aparecem no Inbox, e a sua equipe pode assumir quando quiser.
      </Typography>

      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
        <Button variant={isConnected ? "outlined" : "contained"} href={`/api/integrations/gmail/connect?org=${encodeURIComponent(orgSlug)}`}>
          {isConnected ? "Conectar outra conta" : "Conectar Gmail"}
        </Button>
        <Box sx={{ flex: 1 }} />
        {isConnected && <DisconnectButton orgSlug={orgSlug} channel="email" />}
      </Stack>
    </Stack>
  );
}
