"use client";

import { useState } from "react";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { BookOpen, CalendarDays, ChevronDown, CreditCard, Plus, RefreshCw, UserPlus, Users } from "lucide-react";

interface Topic {
  id: string;
  icon: React.ReactNode;
  title: string;
  /** What the AI does, in plain words. */
  what: string[];
  /** Phrases the company can paste into its rules. */
  examples: string[];
  /** Where it is set up, when it needs something besides the text. */
  setup?: string;
  needs?: "payments";
}

const TOPICS: Topic[] = [
  {
    id: "agenda",
    icon: <CalendarDays size={18} />,
    title: "Agendamento",
    what: [
      "Consulta os horários livres no seu Google Agenda e marca o atendimento, com o nome e o e-mail do cliente.",
      "Respeita os dias e horários de atendimento, a antecedência mínima e o intervalo entre atendimentos definidos em Integrações → Google Agenda.",
      "Usa a duração de cada serviço (Serviços e preços) para reservar o tempo certo, e as vagas por horário: consulta = 1 cliente, aula em grupo = 10.",
      "Para fechar a agenda (feriado, férias, obra), crie no Google Agenda um evento \"Fora do escritório\" ou um evento com \"Fechado\" no título cobrindo o período. A IA não oferece horários ali.",
    ],
    examples: [
      "Ofereça no máximo 3 horários por vez, começando pelo mais próximo.",
      "Só agende com pelo menos 24 horas de antecedência.",
      "Antes de agendar, confirme o serviço, o dia e o horário com o cliente.",
      "Não agende aos sábados à tarde, mesmo que apareça horário livre.",
    ],
    setup: "Conecte o Google Agenda em Integrações.",
  },
  {
    id: "pagamento",
    icon: <CreditCard size={18} />,
    title: "Cobrança pelo chat",
    what: [
      "Envia um link de pagamento (Pix, boleto ou cartão) com os serviços da sua tabela. O valor é sempre calculado pelo sistema: a IA nunca inventa preço nem dá desconto.",
      "Você escolhe QUANDO cobrar no campo \"Regras de cobrança\": antes de agendar, depois, só um sinal, ou só se o cliente pedir.",
      "Quando o pagamento é confirmado, a IA continua a conversa sozinha (ex.: agenda o horário ou envia as orientações).",
    ],
    examples: [
      "Cobre o valor total antes de confirmar o agendamento. Só agende depois do pagamento confirmado.",
      "Não cobre pelo chat: o pagamento é feito no local.",
      "Para pacotes, envie o link de pagamento assim que o cliente escolher o pacote.",
    ],
    setup: "Conecte Asaas, Mercado Pago ou Stripe em Integrações e escreva as regras em Serviços e preços.",
    needs: "payments",
  },
  {
    id: "humano",
    icon: <Users size={18} />,
    title: "Passar para a equipe (handoff)",
    what: [
      "Quando o cliente pede para falar com uma pessoa, a IA transfere na hora. Isso é automático.",
      "Você pode definir outras situações e o MOMENTO da transferência: antes de agendar, depois de agendar, depois de enviar o link de pagamento.",
      "Pode também mandar cada assunto para uma pessoa específica da equipe, pelo nome.",
      "Depois de transferir, a IA para de responder naquela conversa até alguém da equipe devolvê-la no Inbox.",
    ],
    examples: [
      "Se o cliente reclamar ou estiver insatisfeito, transfira para a equipe.",
      "Depois de agendar, diga que o agendamento está pendente de confirmação e transfira para a equipe.",
      "Assuntos financeiros (nota fiscal, reembolso) vão para a Ana.",
      "Pedidos de orçamento acima de 10 pessoas vão para o Carlos.",
    ],
  },
  {
    id: "lead",
    icon: <UserPlus size={18} />,
    title: "Cadastro do lead",
    what: [
      "Todo mundo que conversa vira um lead na tela Leads, e a IA classifica o interesse e escreve um resumo sozinha.",
      "Se quiser, ligue \"Cadastrar o lead no começo da conversa\" (logo abaixo): a IA pede o nome (e, se você escolher, e-mail e telefone) antes de seguir.",
      "No funil de Leads, a IA e os pagamentos movem os cards entre as etapas automáticas.",
    ],
    examples: [
      "Pergunte também como o cliente conheceu a gente e anote no resumo.",
      "Se o cliente já é nosso cliente, trate pelo nome e não peça os dados de novo.",
    ],
  },
  {
    id: "followup",
    icon: <RefreshCw size={18} />,
    title: "Retomar conversas",
    what: [
      "Com \"Chamar de novo quem parou de responder\" ligado, a IA manda uma mensagem a quem sumiu no meio da conversa.",
      "Se o cliente pedir para falar depois (\"me chama amanhã cedo\"), a IA agenda o retorno sozinha.",
      "No WhatsApp, só dentro de 24 horas da última mensagem do cliente (regra do WhatsApp).",
    ],
    examples: ["Ao retomar, lembre o cliente do serviço que ele estava vendo e ofereça ajuda para concluir."],
  },
  {
    id: "conhecimento",
    icon: <BookOpen size={18} />,
    title: "Respostas e tom de voz",
    what: [
      "Responde usando o que está em Seu negócio, Serviços e preços e Mais informações (inclusive arquivos como cardápio e tabela).",
      "Quando não sabe, diz que vai verificar em vez de inventar. Você pode pedir que transfira nesses casos.",
      "Segue o tom que você descrever: formal, descontraído, com ou sem emojis, mensagens curtas.",
    ],
    examples: [
      "Fale de forma simpática e direta, com mensagens curtas e no máximo um emoji.",
      "Nunca fale de concorrentes nem prometa resultados.",
      "Se não souber a resposta, diga que vai confirmar com a equipe e transfira.",
    ],
  },
];

/** "O que a IA sabe fazer": explains each capability with ready-to-use rules the company can insert. */
export function AiCapabilitiesGuide({ paymentsActive, onInsert }: { paymentsActive: boolean; onInsert: (text: string) => void }) {
  const [inserted, setInserted] = useState<Set<string>>(new Set());

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        O que você pode pedir para a IA
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Abra um tema para ver o que a IA faz e clique num exemplo para adicioná-lo às suas regras. Depois, ajuste o texto do
        seu jeito.
      </Typography>
      {TOPICS.map((t) => (
        <Accordion key={t.id} disableGutters variant="outlined" sx={{ "&:not(:last-of-type)": { borderBottom: 0 } }}>
          <AccordionSummary expandIcon={<ChevronDown size={18} />}>
            <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
              <Box sx={{ display: "inline-flex", color: "primary.main" }}>{t.icon}</Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {t.title}
              </Typography>
              {t.needs === "payments" && !paymentsActive && <Chip size="small" variant="outlined" label="Precisa conectar pagamentos" />}
            </Stack>
          </AccordionSummary>
          <AccordionDetails>
            <Stack component="ul" spacing={0.75} sx={{ m: 0, pl: 2.5 }}>
              {t.what.map((w) => (
                <Typography key={w} component="li" variant="body2">
                  {w}
                </Typography>
              ))}
            </Stack>
            {t.setup && (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                Onde configurar: {t.setup}
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5, mb: 0.75 }}>
              Exemplos de regras
            </Typography>
            <Stack spacing={0.75}>
              {t.examples.map((ex) => (
                <Button
                  key={ex}
                  size="small"
                  variant="outlined"
                  color="inherit"
                  startIcon={<Plus size={14} />}
                  disabled={inserted.has(ex)}
                  onClick={() => {
                    onInsert(ex);
                    setInserted((s) => new Set(s).add(ex));
                  }}
                  sx={{ justifyContent: "flex-start", textAlign: "left", textTransform: "none", fontWeight: 400 }}
                >
                  {inserted.has(ex) ? `Adicionado: ${ex}` : ex}
                </Button>
              ))}
            </Stack>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
}
