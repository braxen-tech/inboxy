# ADR 011: Papéis e permissões (RBAC) por empresa

## Contexto
O Inboxy tem três tipos de pessoa que se misturavam no código e no banco:

- **equipe da Braxen** (`PLATFORM_ADMIN_EMAILS`), que usa só o `/admin`;
- **equipe da empresa**: o dono (`organizations.owner_user_id`) e quem entrou por convite (`organization_members`,
  papéis `admin` e `agent`);
- **clientes** da empresa (alunos e compradores): `public.users` com `role = 'end_user'`, só no portal.

Levantamento feito no staging em 12/12/2026:

| # | Falha | Risco |
|---|-------|-------|
| 1 | `organizations_admin_update` e `organizations_owner_update` permitiam UPDATE sem limite de colunas pela API pública. | Um admin trocava o próprio plano, as exceções (`feature_overrides`), tirava a suspensão ou mudava o dono com a chave anon. **Grave.** |
| 2 | `users_self` era `FOR ALL` sem `WITH CHECK`. | Qualquer conta reescrevia o próprio `role` e `organization_id`. Virar `org_owner` de outra empresa desviava os e-mails de venda, que procuram o dono por esse campo. |
| 3 | O gatilho `handle_new_auth_user` ligava compras e matrículas à conta nova pelo e-mail **antes da confirmação**. | Quem se cadastrasse com o e-mail de outra pessoa ficava com os cursos dela. O próprio código (`linkUnclaimedPurchases`) já exigia e-mail confirmado. |
| 4 | 25 políticas usavam `owner_user_id = auth.uid()` (`store_banners`, `store_discounts`, `courses`, `orders`, `digital_products` e outras), no papel `public`. | Admins convidados ficavam de fora; o modelo do banco não batia com o da aplicação. |
| 5 | `public.is_org_admin` era `SECURITY DEFINER` e executável por `authenticated` via RPC. Não contava o dono. | Função exposta na API; no staging nenhum dono tinha linha em `organization_members` (0 membros), então as políticas com `is_org_admin` negavam até o dono. |
| 6 | Papéis checados só na tela: `requireOrgMember` liberava qualquer ação de membro e as regras do Inbox comparavam `role === "admin"`. | Não havia como criar um papel novo sem revisar tela por tela. |
| 7 | Mudança de papel, remoção e convite não iam para o `audit_log`. | Sem trilha de quem deu acesso a quem. |
| 8 | Mesmo e-mail aluno numa empresa e membro de outra: `/` mandava qualquer `end_user` para o portal e a página de obrigado da compra só reconhecia contas `end_user`. | Membro que comprava um curso não conseguia entrar no painel, ou era mandado criar uma conta que já existia. |
| 9 | `ensureUserOrganization` rodava em todo login fora do portal. | Um admin ou agente convidado ganhava uma empresa vazia só dele. |

## Referências
- **Slack**: um *Primary Owner* único (transfere e apaga o workspace), *Owners*, *Admins* sem acesso à cobrança,
  *Members* e *Guests*; auditoria é um papel à parte.
- **Stripe**: papéis fixos (Administrator, Developer, Analyst, View only…); o *Account owner* é um Administrator
  especial que pode encerrar a conta. Quem entra por SSO sem papel recebe `view_only`.
- **Shopify**: dono da loja, equipe com permissões, e *collaborator accounts* para parceiros: o parceiro pede as
  permissões, o dono aprova só as necessárias, e o colaborador nunca pode ser Administrator.
- **Hotmart**: a *Central de Colaboradores* cria perfis com grupos de permissão (vendas, relatórios, produtos…) sem
  compartilhar a senha; dados pessoais e "Minha conta" ficam só com o titular. O comprador (aluno) é outra conta,
  na área de membros.
- **Intercom**: permissões por pessoa da equipe e registro de atividade (*Teammate activity logs*) visível só para
  quem gerencia a equipe.

O padrão comum: (1) equipe da plataforma separada das contas dos clientes dela; (2) papéis fixos e poucos, com um
dono único que guarda cobrança e transferência; (3) clientes finais fora do modelo de equipe; (4) trilha de auditoria
só de leitura; (5) acesso de suporte só com consentimento do dono e com prazo.

## Decisão
1. **Três identidades, sem mistura.** Equipe da plataforma (`PLATFORM_ADMIN_EMAILS`, só `/admin`), equipe da empresa
   (dono + `organization_members`) e clientes (`users.role = 'end_user'`). Ser cliente nunca dá acesso ao painel, e
   ser da equipe de uma empresa não impede ser cliente de outra: em `/` a equipe vence (`decideLanding`), e o portal
   aceita qualquer conta.
2. **Papéis fixos por empresa:** `owner` (derivado de `owner_user_id`), `admin`, `agent`, `viewer` (leitura).
   Guardados: `admin | agent | viewer`. O dono também tem uma linha `admin` em `organization_members` (backfill na
   00084 e na criação da empresa).
3. **Um mapa de permissões** em `src/lib/permissions.ts` (`ROLE_PERMISSIONS`). Server actions começam com
   `requireOrgPermission(orgSlug, permission, ...features)`; `requireOrgAdmin*` e `requireOrgMember*` viram atalhos
   para `org.manage` e `org.access`. Tela, menu e serviço (Inbox) leem `can(role, permission)`.
   - só o dono: `org.billing`, `org.transfer`, `team.manage_admins` (como Slack, Stripe e Shopify);
   - admin: o resto (telas da empresa, equipe de agentes e leitura, Inbox completo);
   - agente: Inbox nas próprias conversas e na fila, leads, cobrança no chat, o próprio perfil;
   - leitura: vê todo o Inbox e os leads, não responde nem altera nada.
   - `checkRoleChange` decide convites, trocas e remoções: ninguém altera o próprio papel nem o do dono; admins
     gerenciam agentes e leitura; só o dono mexe em admins.
4. **RLS no mesmo modelo, em dois níveis:** `private.is_org_member` e `private.is_org_admin`, no schema `private`
   (fora da API). Contam o dono e ignoram empresas removidas ou suspensas. As permissões finas ficam na aplicação,
   que lê e grava com o service role depois do `requireOrgPermission`; o RLS é a segunda barreira para a chave pública.
   Ninguém faz UPDATE em `organizations` nem em `users` pela API.
5. **Auditoria só de acréscimo:** convites, entrada, troca de papel, remoção, suspensão e reativação vão para
   `audit_log` com `details.target_user_id`/`target_email` (índice por pessoa). Um gatilho impede UPDATE e DELETE,
   inclusive pelo service role.
6. **`/admin/users`:** lista e busca de todas as pessoas (empresa, papel, último acesso, status), suspender e
   reativar (ban do Supabase Auth, vale para todas as empresas e para o portal), reenviar convite pendente e ver as
   empresas e o histórico de cada uma. Toda ação passa por `requirePlatformAdmin` e fica auditada.

## Fora do escopo (próximos passos)
- **"Entrar como" para o suporte:** não implementado. Proposta: o dono liga "Permitir acesso do suporte" por N dias
  (como o Shopify faz com colaboradores), o staff entra numa sessão marcada (faixa na tela, somente leitura por
  padrão, sem cobrança nem equipe), e o início, o fim e cada escrita vão para o `audit_log` e para o sino do dono.
- **Papéis personalizados:** só se um cliente pedir. O mapa já separa permissão de papel, então um papel novo é uma
  entrada em `ROLE_PERMISSIONS`; papéis por empresa exigiriam uma tabela e editor.
- **Transferir a empresa** (`org.transfer`) e tela de auditoria para o dono (`audit.read`): permissões já existem.
- `public.is_org_admin` continua só porque a política `notifications_admin_read` (00083) usa a função e ainda compara
  `owner_user_id`. Trocar por `private.is_org_admin` e remover a função pública.
- As políticas `tenant_isolation` (`conversations`, `messages`, `contacts`…) dependem de uma claim `org_id` que
  nenhum hook preenche: na prática negam tudo à chave pública. Substituir por `private.is_org_member`, ou remover.
- Webhooks de venda (`asaas`, `stripe-connect`) ainda procuram o comprador com `role = 'end_user'`; a biblioteca do
  portal liga a compra na próxima visita (`linkUnclaimedPurchases`), mas o ideal é ligar pelo e-mail confirmado de
  qualquer conta.
- A lista do `/admin/users` lê até 10 mil contas do Auth em memória. Acima disso, mover a junção para uma função SQL
  só do service role.
