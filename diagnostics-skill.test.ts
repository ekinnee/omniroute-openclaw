import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const skillDir = resolve(__dirname, "skills/omniroute-diagnostics");

function run(script: string, input: string) {
  const result = spawnSync(process.execPath, [resolve(skillDir, "scripts", script)], {
    input,
    encoding: "utf8",
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

// Synthetic values only: each is a marker that must never reach the output.
const SECRETS = [
  "sk-synthetic-fragment",
  "vault://synthetic/ref",
  "other-provider-secret",
  "private.example.internal",
  "synthetic prompt text",
  "Bearer synthetic-token",
];

function expectNoSecrets(output: string) {
  for (const secret of SECRETS) {
    expect(output).not.toContain(secret);
  }
}

describe("omniroute-diagnostics auth-source filter", () => {
  const status = {
    auth: {
      providers: [
        {
          provider: "other",
          effective: { kind: "env", detail: "other-provider-secret" },
          env: { value: "other-provider-secret", source: "env: OTHER_KEY" },
        },
        {
          provider: "omniroute",
          effective: { kind: "models.json", detail: "sk-synthetic-fragment" },
          profiles: { count: 2, labels: ["omniroute:default=sk-synthetic-fragment"] },
          env: { value: "sk-synthetic-fragment", source: "env: OMNIROUTE_API_KEY" },
          modelsJson: { value: "vault://synthetic/ref", source: "models.json: vault://synthetic/ref" },
        },
      ],
    },
  };

  it("prints only the reported source and candidate presence", () => {
    const { status: code, output } = run("auth-source.mjs", JSON.stringify(status));
    expect(code).toBe(0);
    expect(output).toBe(
      [
        "omniroute reported source: models.json",
        "auth profiles: 2",
        "environment candidate: present",
        "models.json candidate: present",
        "",
      ].join("\n"),
    );
    expectNoSecrets(output);
  });

  it("does not echo an unrecognized source label", () => {
    const tampered = structuredClone(status);
    tampered.auth.providers[1].effective.kind = "sk-synthetic-fragment";
    const { output } = run("auth-source.mjs", JSON.stringify(tampered));
    expect(output).toContain("omniroute reported source: unrecognized");
    expectNoSecrets(output);
  });

  it("prints nothing from input that cannot be parsed", () => {
    const { status: code, output } = run(
      "auth-source.mjs",
      `warning: sk-synthetic-fragment\n${JSON.stringify(status).slice(0, 80)}`,
    );
    expect(code).toBe(2);
    expect(output).toBe("auth status: could not be read safely; do not print the raw output\n");
  });
});

describe("omniroute-diagnostics log-summary filter", () => {
  const line = (message: string, raw?: unknown, subsystem = "agents/model-fallback") =>
    JSON.stringify({
      type: "log",
      time: "2026-12-04T12:06:50.494-06:00",
      level: "warn",
      subsystem,
      message,
      ...(raw === undefined ? {} : { raw: JSON.stringify(raw) }),
    });

  const logs = [
    JSON.stringify({ type: "meta", file: "/home/private.example.internal/log" }),
    line("model fallback decision", {
      "1": {
        candidateProvider: "omniroute",
        status: 401,
        code: "provider_not_configured",
        requestId: "req_abc123XYZ",
        prompt: "synthetic prompt text",
        url: "https://private.example.internal/v1?key=sk-synthetic-fragment",
        authorization: "Bearer synthetic-token",
      },
    }),
    line("omniroute request failed: synthetic prompt text at https://private.example.internal"),
    line("unrelated line with sk-synthetic-fragment", undefined, "gateway/channels"),
  ].join("\n");

  it("prints only timestamp, status, code, and request ID", () => {
    const { status: code, output } = run("log-summary.mjs", logs);
    expect(code).toBe(0);
    expect(output).toBe(
      [
        "time=2026-12-04T12:06:50.494-06:00 status=401 code=provider_not_configured request_id=req_abc123XYZ",
        "summary: 3 log lines read, 2 OmniRoute-related, 1 of those had no status, code, or request ID",
        "",
      ].join("\n"),
    );
    expectNoSecrets(output);
  });

  it("does not echo a malformed timestamp", () => {
    const entry = JSON.parse(line("omniroute failed status=500"));
    entry.time = "sk-synthetic-fragment";
    const { output } = run("log-summary.mjs", JSON.stringify(entry));
    expect(output).toContain("time=unknown status=500");
    expectNoSecrets(output);
  });

  it("prints nothing from the input when any line cannot be parsed", () => {
    const { status: code, output } = run(
      "log-summary.mjs",
      `${logs}\nplain omniroute line: Bearer synthetic-token status=401`,
    );
    expect(code).toBe(2);
    expect(output).toBe(
      "logs: could not be parsed safely; ask the user for a sanitized excerpt instead of reading raw logs\n",
    );
  });
});

describe("omniroute-diagnostics default workflow", () => {
  const skill = readFileSync(resolve(skillDir, "SKILL.md"), "utf8");
  const commands = [...skill.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).join("\n");

  it("sends no inference, refreshes nothing, and publishes nothing", () => {
    expect(commands).not.toMatch(/--refresh|--probe|gh issue create|openclaw (agent|message|infer)\b/);
    expect(commands).not.toMatch(/\bgrep\b/);
  });

  it("filters auth status and logs before they reach the transcript", () => {
    expect(commands).toMatch(/models status --agent "\$AGENT" --json 2>\/dev\/null \|\s*\\?\s*node .*auth-source\.mjs/);
    expect(commands).toMatch(/logs [^\n|]*--json 2>\/dev\/null \|\s*\\?\s*node .*log-summary\.mjs/);
  });

  it("names the same agent for the audit and the status check", () => {
    expect(commands).toContain('catalog-audit-bin.js" --agent "$AGENT" --json');
    expect(commands).not.toContain("--agent main");
  });
});
