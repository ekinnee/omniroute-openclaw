#!/usr/bin/env node
// Reads `openclaw models status --json` on stdin and prints only where OpenClaw
// says the OmniRoute credential comes from. The status JSON holds credential
// fragments and SecretRef identifiers for every provider, so nothing from the
// input is echoed: output is built from fixed strings, booleans, and a count.
const KINDS = new Set(["env", "models.json", "profiles", "synthetic", "aws-sdk", "missing"]);

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  let providers;
  try {
    providers = JSON.parse(input).auth.providers;
    if (!Array.isArray(providers)) {
      throw new Error("no provider list");
    }
  } catch {
    console.log(
      "auth status: could not be read; check that the agent id exists, and do not print the raw output",
    );
    process.exitCode = 2;
    return;
  }
  const entry = providers.find((p) => p && p.provider === "omniroute");
  if (!entry || typeof entry !== "object") {
    console.log("omniroute reported source: none listed");
    return;
  }
  const kind = entry.effective && entry.effective.kind;
  const count = entry.profiles && entry.profiles.count;
  console.log(`omniroute reported source: ${KINDS.has(kind) ? kind : "unrecognized"}`);
  console.log(`auth profiles: ${Number.isInteger(count) && count >= 0 ? count : "unknown"}`);
  console.log(`environment candidate: ${entry.env ? "present" : "absent"}`);
  console.log(`models.json candidate: ${entry.modelsJson ? "present" : "absent"}`);
});
