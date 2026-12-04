#!/usr/bin/env node
// Reads `openclaw logs --json` on stdin and prints, for log records that
// OpenClaw attributes to the OmniRoute provider, only a timestamp, HTTP status,
// failure reason, error code, and request ID.
//
// Log text can hold prompts, private URLs, or credentials that redaction
// missed, so free text is never searched or printed. Values are read only from
// named fields of the structured record, and each must pass a strict check:
// the status is a number, reasons and codes come from fixed lists, and a
// request ID must have a known identifier shape. If any line cannot be parsed,
// nothing from the input is printed at all.
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
// OpenClaw's failover reasons (packages/gateway-protocol failover-reasons).
const REASONS = new Set([
  "auth",
  "auth_permanent",
  "format",
  "rate_limit",
  "overloaded",
  "billing",
  "server_error",
  "route_unavailable",
  "timeout",
  "tls_certificate",
  "context_overflow",
  "model_not_found",
  "session_expired",
  "empty_response",
  "no_error_details",
  "unclassified",
  "unknown",
]);
// Error codes and types that OmniRoute and its upstream providers return.
const CODES = new Set([
  "provider_not_configured",
  "model_cooldown",
  "rate_limit_error",
  "rate_limit_exceeded",
  "authentication_error",
  "invalid_api_key",
  "permission_error",
  "insufficient_quota",
  "billing_error",
  "invalid_request_error",
  "not_found_error",
  "model_not_found",
  "overloaded_error",
  "api_error",
  "server_error",
  "timeout_error",
  "context_length_exceeded",
]);
const REQUEST_ID =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:req|request|chatcmpl|gen|msg)[-_][A-Za-z0-9]{6,48})$/;

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// The structured arguments of a log call are the object values of `raw`.
function structuredRecords(entry) {
  if (typeof entry.raw !== "string") {
    return [];
  }
  let raw;
  try {
    raw = JSON.parse(entry.raw);
  } catch {
    return [];
  }
  return isRecord(raw) ? Object.values(raw).filter(isRecord) : [];
}

// A fallback record names the provider that produced the result as
// `candidateProvider`; other records use `provider`.
function attributedToOmniRoute(record) {
  const owner = "candidateProvider" in record ? record.candidateProvider : record.provider;
  return owner === "omniroute";
}

function pick(values, allowed) {
  let seen = false;
  for (const value of values) {
    if (typeof value !== "string" || value === "") {
      continue;
    }
    if (allowed.has(value)) {
      return value;
    }
    seen = true;
  }
  // A value was logged but is masked or not on the list: say so without echoing it.
  return seen ? "other" : "-";
}

function describe(record) {
  const native = isRecord(record.nativeError) ? record.nativeError : {};
  const statusValue = [record.status, record.statusCode, native.status].find(
    (value) => Number.isInteger(value) && value >= 100 && value <= 599,
  );
  const ids = [record.requestId, record.request_id, native.requestId, native.request_id].filter(
    (value) => typeof value === "string" && value !== "",
  );
  const id = ids.find((value) => REQUEST_ID.test(value));
  return {
    status: statusValue === undefined ? "-" : String(statusValue),
    reason: pick([record.reason, record.failoverReason], REASONS),
    code: pick([record.code, record.providerErrorType, record.errorType, native.code, native.type], CODES),
    requestId: id ?? (ids.length > 0 ? "present" : "-"),
  };
}

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const rows = [];
  let logLines = 0;
  let attributed = 0;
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
    if (!isRecord(entry) || typeof entry.type !== "string") {
      console.log(
        "logs: could not be parsed safely; ask the user for a sanitized excerpt instead of reading raw logs",
      );
      process.exitCode = 2;
      return;
    }
    if (entry.type !== "log") {
      continue;
    }
    logLines += 1;
    for (const record of structuredRecords(entry).filter(attributedToOmniRoute)) {
      attributed += 1;
      const { status, reason, code, requestId } = describe(record);
      if (status === "-" && reason === "-" && code === "-" && requestId === "-") {
        continue;
      }
      const time = typeof entry.time === "string" && TIME.test(entry.time) ? entry.time : "unknown";
      rows.push(`time=${time} status=${status} reason=${reason} code=${code} request_id=${requestId}`);
    }
  }
  if (logLines === 0) {
    console.log(
      "logs: no log lines were read; the logs command probably failed, so this says nothing about errors",
    );
    process.exitCode = 3;
    return;
  }
  for (const row of rows) {
    console.log(row);
  }
  console.log(
    `summary: ${logLines} log lines read, ${attributed} records attributed to the omniroute provider, ` +
      `${rows.length} with a status, reason, code, or request ID`,
  );
});
