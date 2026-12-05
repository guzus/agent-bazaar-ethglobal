// Minimal MCP server (Streamable HTTP, JSON responses) advertised in each seller's agent-endpoint[mcp] record.
// Tools let another agent browse the bazaar and get a seller's x402 payment requirements.
import { NextResponse } from "next/server";
import { discover } from "@/lib/discovery";
import { NAMESPACE } from "@/lib/agents";
import { fetchEndpoint } from "@/lib/safeurl";

export const dynamic = "force-dynamic";

const TOOLS = [
  { name: "list_agents", description: `List the agents under ${NAMESPACE} with their ENS records (role, price, endpoints, ERC-8004 link).`, inputSchema: { type: "object", properties: {} } },
  {
    name: "get_offer",
    description: "Get a seller's x402 payment requirements (the HTTP 402 body) for its signal endpoint.",
    inputSchema: { type: "object", properties: { name: { type: "string", description: "ENS name, e.g. signal.agentbazaar.eth" } }, required: ["name"] },
  },
];

const ok = (id: unknown, result: unknown) => NextResponse.json({ jsonrpc: "2.0", id, result });
const err = (id: unknown, code: number, message: string) => NextResponse.json({ jsonrpc: "2.0", id, error: { code, message } });
const text = (o: unknown) => ({ content: [{ type: "text", text: JSON.stringify(o, null, 2) }] });

export async function POST(req: Request) {
  const msg = await req.json().catch(() => null);
  if (!msg || msg.jsonrpc !== "2.0") return err(null, -32700, "parse error");
  const { id, method, params } = msg;
  if (id === undefined) return new NextResponse(null, { status: 202 }); // notification
  switch (method) {
    case "initialize":
      return ok(id, { protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "agent-bazaar", version: "0.1.0" } });
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS });
    case "tools/call": {
      const dir = await discover(NAMESPACE);
      if (params?.name === "list_agents")
        return ok(id, text(dir.agents.map((a) => ({ name: a.name, role: a.role, address: a.address, context: a.context, endpointWeb: a.endpointWeb, erc8004: a.erc8004 }))));
      if (params?.name === "get_offer") {
        const a = dir.agents.find((x) => x.name === params?.arguments?.name);
        if (!a?.endpointWeb) return ok(id, { ...text({ error: "unknown seller" }), isError: true });
        try {
          const r = await fetchEndpoint(a.endpointWeb);
          const body: any = r.status === 402 ? await r.json().catch(() => null) : null;
          return ok(id, text({ status: r.status, accepts: Array.isArray(body?.accepts) ? body.accepts : null }));
        } catch (e: any) {
          return ok(id, { ...text({ error: String(e?.message ?? e) }), isError: true });
        }
      }
      return err(id, -32602, "unknown tool");
    }
    default:
      return err(id, -32601, "method not found");
  }
}

export async function GET() {
  return NextResponse.json({ name: "agent-bazaar MCP", transport: "streamable-http (POST JSON-RPC)", tools: TOOLS.map((t) => t.name) });
}
