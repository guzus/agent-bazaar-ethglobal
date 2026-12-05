// Which model would the trader use with this key, and does a JSON decision come back?
import { pickModel, chatJSON } from "../../lib/llm";
console.log("model:", await pickModel().catch((e) => "ERR " + e.message));
console.log(await chatJSON<{ ok: boolean }>("Reply with JSON only.", 'Return {"ok": true}').catch((e) => "ERR " + e.message));
