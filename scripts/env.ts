// Load throwaway testnet keys from a 0600 file outside the repo (default ~/.agent-bazaar/keys.env).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const file = process.env.AGENT_BAZAAR_KEYS || path.join(os.homedir(), ".agent-bazaar", "keys.env");
if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
