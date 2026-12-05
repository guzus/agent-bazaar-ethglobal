const base = process.env.LLM_BASE_URL, key = process.env.LLM_API_KEY;
const sys = (await import("../../lib/prompts.ts")).DECISION_SYSTEM;
const user = 'Signals: [{"asset":"ETH","direction":"flat","confidence":0.05},{"asset":"HBAR","direction":"flat","confidence":0.05}]\nBalances: {"uniswap-sepolia":{"ETH":0.015,"USDC":20},"saucerswap-hedera":{"HBAR":6.94,"USDC":2.47}}';
const r = await fetch(base + "/chat/completions", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify({ model: "anthropic-api/claude-sonnet-5-5", max_tokens: 500, messages: [{ role: "system", content: sys }, { role: "user", content: user }] }) });
const j = await r.json(); console.log(JSON.stringify(j.choices?.[0]), j.usage);
