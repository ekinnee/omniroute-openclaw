#!/usr/bin/env node
// Reads `openclaw logs --json` on stdin and prints, for OmniRoute-related lines,
// only a timestamp, HTTP status, error code, and request ID. Log messages can
// hold prompts, private URLs, or credentials that redaction missed, so the
// message text itself is never printed. If any line cannot be parsed, nothing
// from the input is printed at all.
const RELEVANT = /omniroute|provider-error|model-fallback/i;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const STATUS = /\b(?:status|statusCode|HTTP)\b["'=:\s]{1,4}([1-5]\d\d)\b/i;
const CODE = /\bcode["'=:\s]{1,4}([a-z][a-z0-9_]{2,47})\b/;
const REQUEST_ID =
  /\b(?:x-request-id|request[-_ ]?id|requestId)["'=:\s]{1,4}([A-Za-z0-9][A-Za-z0-9_-]{5,63})\b/;

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const rows = [];
  let relevant = 0;
  let withoutFields = 0;
  let logLines = 0;
  for (const line of input.split("\n")) {
    if (!line.trim()) {
      continue;
    }
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      entry = undefined;
    }
    if (!entry || typeof entry !== "object" || typeof entry.type !== "string") {
      console.log(
        "logs: could not be parsed safely; ask the user for a sanitized excerpt instead of reading raw logs",
      );
      process.exitCode = 2;
      return;
    }
    if (entry.type !== "log" || typeof entry.message !== "string") {
      continue;
    }
    logLines += 1;
    const subsystem = typeof entry.subsystem === "string" ? entry.subsystem : "";
    // `raw` is the structured record behind the message; status and code live there.
    const text = typeof entry.raw === "string" ? entry.raw : entry.message;
    if (!RELEVANT.test(entry.message) && !RELEVANT.test(subsystem) && !RELEVANT.test(text)) {
      continue;
    }
    relevant += 1;
    const status = STATUS.exec(text)?.[1];
    const code = CODE.exec(text)?.[1];
    const requestId = REQUEST_ID.exec(text)?.[1];
    if (!status && !code && !requestId) {
      withoutFields += 1;
      continue;
    }
    const time = typeof entry.time === "string" && TIME.test(entry.time) ? entry.time : "unknown";
    rows.push(
      `time=${time} status=${status ?? "-"} code=${code ?? "-"} request_id=${requestId ?? "-"}`,
    );
  }
  for (const row of rows) {
    console.log(row);
  }
  console.log(
    `summary: ${logLines} log lines read, ${relevant} OmniRoute-related, ` +
      `${withoutFields} of those had no status, code, or request ID`,
  );
});
