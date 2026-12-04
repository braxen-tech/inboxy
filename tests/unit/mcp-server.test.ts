import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildInboxyMcpServer } from "@/infrastructure/mcp/server";

async function connect(scopes: ("read" | "write")[]) {
  const server = buildInboxyMcpServer({} as SupabaseClient, { keyId: "k", orgId: "o", scopes, userId: null });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe("Inboxy MCP server", () => {
  it("lists the tools", async () => {
    const client = await connect(["read"]);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["add_internal_note", "get_conversation", "get_lead", "list_conversations", "list_leads", "send_message"].sort(),
    );
  });

  it("refuses writes with a read-only key", async () => {
    const client = await connect(["read"]);
    const r = await client.callTool({
      name: "send_message",
      arguments: { conversation_id: "6f1c2b1e-5d2a-4b8e-9a51-1f2d3c4b5a69", text: "Oi" },
    });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toContain("só de leitura");
  });
});

describe("over HTTP (stateless, like /api/mcp)", () => {
  it("answers tools/list in one request", async () => {
    const { WebStandardStreamableHTTPServerTransport } = await import("@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js");
    const server = buildInboxyMcpServer({} as SupabaseClient, { keyId: "k", orgId: "o", scopes: ["read"], userId: null });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    const res = await transport.handleRequest(
      new Request("https://x/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } },
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.serverInfo.name).toBe("inboxy");
  });
});
