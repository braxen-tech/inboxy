import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateApiKey } from "@/application/services/api-keys";
import { buildInboxyMcpServer } from "@/infrastructure/mcp/server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { readApiKey } from "@/lib/api-keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unauthorized(message: string) {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message }, id: null }), {
    status: 401,
    headers: { "content-type": "application/json", "www-authenticate": 'Bearer realm="inboxy"' },
  });
}

/** Stateless MCP (Streamable HTTP): each request is authenticated by the company's API key. */
async function handle(request: Request): Promise<Response> {
  const key = readApiKey(request.headers);
  if (!key) return unauthorized("Envie a chave do Inboxy no cabeçalho Authorization: Bearer ibx_…");
  const db = getAdminClient();
  const ctx = await authenticateApiKey(db, key);
  if (!ctx) return unauthorized("Chave inválida, revogada ou o plano não inclui a conexão MCP.");

  const server = buildInboxyMcpServer(db, ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export { handle as GET, handle as POST, handle as DELETE };
