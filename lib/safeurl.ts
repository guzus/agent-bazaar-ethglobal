// Endpoints come from ENS records that agents can edit (agent-endpoint[web] is delegated), so treat them as untrusted:
// https only, no credentials, no redirects, and every resolved IP must be public. The connection is pinned to the
// vetted address (custom lookup), so a second DNS answer cannot rebind it to an internal host.
// ALLOW_LOCAL_ENDPOINTS=1 relaxes this for local development only.
import dns from "node:dns";
import net from "node:net";
import { Agent, fetch as ufetch } from "undici";

const local = () => process.env.ALLOW_LOCAL_ENDPOINTS === "1";

function isPrivateIp(ip: string): boolean {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return v === "::" || v === "::1" || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("64:ff9b:");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224
  );
}

export function checkEndpoint(raw: string | null | undefined): URL {
  if (!raw) throw new Error("no endpoint");
  const u = new URL(raw);
  if (u.protocol !== "https:" && !(local() && u.protocol === "http:")) throw new Error(`endpoint must be https: ${raw}`);
  if (u.username || u.password) throw new Error("endpoint must not carry credentials");
  const h = u.hostname.replace(/^\[|\]$/g, "");
  if (!local() && (net.isIP(h) || h === "localhost" || !h.includes("."))) throw new Error(`endpoint host not allowed: ${h}`);
  return u;
}

// lookup used for the actual socket: resolve, refuse any private answer, connect to exactly what was vetted.
const guardedLookup: typeof dns.lookup = ((hostname: string, options: any, cb: any) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs: any) => {
    if (err) return cb(err);
    const list = (addrs as dns.LookupAddress[]) ?? [];
    if (!list.length) return cb(new Error(`no address for ${hostname}`));
    const bad = list.find((a) => isPrivateIp(a.address));
    if (bad && !local()) return cb(new Error(`endpoint ${hostname} resolves to a private address`));
    if (options?.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}) as any;

const dispatcher = new Agent({ connect: { lookup: guardedLookup } });

// Dev only: route requests for the public base URL to a local server (both vars unset in production).
function rewrite(raw: string) {
  const from = process.env.DEV_ENDPOINT_REWRITE_FROM, to = process.env.DEV_ENDPOINT_REWRITE_TO;
  return from && to && local() && raw.startsWith(from) ? to + raw.slice(from.length) : raw;
}

export async function fetchEndpoint(raw: string, init: { headers?: Record<string, string> } = {}) {
  checkEndpoint(raw);
  const u = checkEndpoint(rewrite(raw));
  return ufetch(u, { ...init, redirect: "manual", dispatcher, signal: AbortSignal.timeout(60_000) });
}
