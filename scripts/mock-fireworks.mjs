// Test fixture only: a local stand-in for the Fireworks chat completions endpoint, used to
// exercise the live streaming path, metrics and fallback without a real key.
//   node scripts/mock-fireworks.mjs            (port 8787)
//   FIREWORKS_API_KEY=test FIREWORKS_BASE_URL=http://localhost:8787/v1 npm run dev
// MOCK_FAIL=risks makes that pass return HTTP 500; MOCK_HANG=actions makes it never answer.
import { createServer } from "node:http";

const CANNED = {
  summary: "TITLE: Mock stream brief\nTLDR: This text was streamed by the local mock server, not by Fireworks.\nPOINT: The mock exists to test streaming and metrics.\nPOINT: It returns fixed lines for every pass.",
  decisions: "DECISION: Use the mock only for tests | Dev | It needs no API key\nQUESTION: Is the real key configured in production? | -",
  actions: "ACTION: Replace the mock with a real Fireworks key | Dev | Friday | high | open\nACTION: Verify streaming in the browser | QA | Today | medium | in_progress",
  risks: "RISK: Mock output could be mistaken for model output | medium | Label it clearly",
  followup: "Subject: Mock follow-up\n\nHi team,\nThis message came from the mock server.",
};
const fail = (process.env.MOCK_FAIL ?? "").split(",");
const hang = (process.env.MOCK_HANG ?? "").split(",");

function passOf(system) {
  if (system.includes("TITLE:")) return "summary";
  if (system.includes("DECISION:")) return "decisions";
  if (system.includes("ACTION:")) return "actions";
  if (system.includes("RISK:")) return "risks";
  return "followup";
}

createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const payload = JSON.parse(body || "{}");
  const pass = passOf(payload.messages?.[0]?.content ?? "");
  if (hang.includes(pass)) return;
  if (fail.includes(pass)) {
    res.writeHead(500, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: { message: "mock failure" } }));
  }
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const words = CANNED[pass].split(/(?<= )/);
  await new Promise((r) => setTimeout(r, 150 + Math.random() * 200));
  for (const word of words) {
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: word } }] })}\n\n`);
    await new Promise((r) => setTimeout(r, 25));
  }
  res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 900, completion_tokens: words.length, total_tokens: 900 + words.length }, perf_metrics: { "fireworks-server-time-to-first-token": "0.150", "fireworks-server-processing-time": "0.900" } })}\n\n`);
  res.end("data: [DONE]\n\n");
}).listen(Number(process.env.PORT ?? 8787), () => console.log("mock Fireworks on", process.env.PORT ?? 8787));
