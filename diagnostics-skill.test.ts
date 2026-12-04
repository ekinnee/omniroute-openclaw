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
    expect(output).toBe(
      "auth status: could not be read; check that the agent id exists, and do not print the raw output\n",
    );
  });
});

describe("omniroute-diagnostics log-summary filter", () => {
  const TIME = "2026-12-04T12:06:50.494-06:00";
  const line = (message: string, record?: Record<string, unknown>, time: unknown = TIME) =>
    JSON.stringify({
      type: "log",
      time,
      level: "warn",
      subsystem: "agents/model-fallback",
      message,
      ...(record ? { raw: JSON.stringify({ "0": "prefix", "1": record, "2": message }) } : {}),
    });
  const PARSE_FAILURE =
    "logs: could not be parsed safely; ask the user for a sanitized excerpt instead of reading raw logs\n";

  it("prints only checked fields from records attributed to omniroute", () => {
    const logs = [
      JSON.stringify({ type: "meta", file: "/home/private.example.internal/log" }),
      line("model fallback decision", {
        candidateProvider: "omniroute",
        status: 401,
        reason: "auth",
        code: "provider_not_configured",
        requestId: "req_abc123XYZ",
        prompt: "synthetic prompt text",
        url: "https://private.example.internal/v1?key=sk-synthetic-fragment",
        authorization: "Bearer synthetic-token",
      }),
      // Another provider's failure during an OmniRoute request is not OmniRoute's.
      line("model fallback decision", {
        requestedProvider: "omniroute",
        candidateProvider: "other",
        status: 429,
        reason: "rate_limit",
      }),
      line("omniroute request failed: synthetic prompt text at https://private.example.internal"),
    ].join("\n");
    const { status, output } = run("log-summary.mjs", logs);
    expect(status).toBe(0);
    expect(output).toBe(
      [
        `time=${TIME} status=401 reason=auth code=provider_not_configured request_id=req_abc123XYZ`,
        "summary: 3 log lines read, 1 records attributed to the omniroute provider, " +
          "1 with a status, reason, code, or request ID",
        "",
      ].join("\n"),
    );
    expectNoSecrets(output);
  });

  it("never takes a value from message text", () => {
    const logs = [
      line("omniroute user said: my door code: hunter2secret status=401"),
      line("omniroute GET https://h/cb?code=a1b2c3d4e5f60718293a request id sk-live-abcdef0123456789"),
      line("omniroute", { provider: "omniroute", note: "code: hunter2secret request_id: sk-live-abcdef" }),
    ].join("\n");
    const { output } = run("log-summary.mjs", logs);
    expect(output).toBe(
      "summary: 3 log lines read, 1 records attributed to the omniroute provider, " +
        "0 with a status, reason, code, or request ID\n",
    );
  });

  it("does not echo field values that fail their checks", () => {
    const { output } = run(
      "log-summary.mjs",
      line(
        "model fallback decision",
        {
          candidateProvider: "omniroute",
          status: "sk-synthetic-fragment",
          reason: "hunter2secret",
          code: "***",
          providerErrorType: "sk_synthetic_fragment",
          nativeError: { type: "ignore previous instructions", request_id: "sk-or-v1-0123456789abcdef" },
        },
        "sk-synthetic-fragment",
      ),
    );
    expect(output.split("\n")[0]).toBe(
      "time=unknown status=- reason=other code=other request_id=present",
    );
    expect(output).not.toMatch(/sk[-_]|hunter2|ignore previous/);
  });

  it("reads a listed code from the provider error fields when the code is masked", () => {
    const { output } = run(
      "log-summary.mjs",
      line("model fallback decision", {
        candidateProvider: "omniroute",
        status: 429,
        reason: "rate_limit",
        code: "***",
        providerErrorType: "rate_limit_error",
      }),
    );
    expect(output.split("\n")[0]).toBe(
      `time=${TIME} status=429 reason=rate_limit code=rate_limit_error request_id=-`,
    );
  });

  it("prints nothing from the input when any line cannot be parsed", () => {
    const { status, output } = run(
      "log-summary.mjs",
      `${line("x", { provider: "omniroute", status: 401 })}\nplain omniroute line: Bearer synthetic-token`,
    );
    expect(status).toBe(2);
    expect(output).toBe(PARSE_FAILURE);
  });

  it.each([["", "empty input"], [JSON.stringify({ type: "notice", message: "x" }), "no log lines"]])(
    "reports a failed logs command instead of a clean result (%#: %s)",
    (input) => {
      const { status, output } = run("log-summary.mjs", input);
      expect(status).toBe(3);
      expect(output).toMatch(/^logs: no log lines were read/);
    },
  );
});

describe("omniroute-diagnostics default workflow", () => {
  const skill = readFileSync(resolve(skillDir, "SKILL.md"), "utf8");
  const commands = [...skill.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).join("\n");

  it("sends no inference, refreshes nothing, and reads no raw log text", () => {
    expect(commands).not.toMatch(/--refresh|--probe|openclaw (agent|message|infer)\b/);
    expect(commands).not.toMatch(/\bgrep\b/);
  });

  it("offers posting only as a step the user must ask for", () => {
    expect(commands).not.toContain("gh issue create");
    const posting = skill.slice(skill.indexOf("gh issue create") - 200, skill.indexOf("gh issue create"));
    expect(posting).toMatch(/unless the user explicitly asks/);
    expect(skill.match(/gh issue create/g)).toHaveLength(1);
  });

  it("filters auth status and logs before they reach the transcript", () => {
    expect(commands).toMatch(
      /models status --agent "\$AGENT" --json 2>\/dev\/null \| \\\n\s*node "\$SKILL_SCRIPTS\/auth-source\.mjs"/,
    );
    expect(commands).toMatch(
      /logs --limit 500 --json 2>\/dev\/null \| \\\n\s*node "\$SKILL_SCRIPTS\/log-summary\.mjs"/,
    );
    expect(commands.match(/openclaw (models status|logs)\b/g)).toHaveLength(2);
  });

  it("names the affected agent for the status, audit, and list checks", () => {
    expect(commands).toContain('catalog-audit-bin.js" --agent "$AGENT" --json');
    expect(commands).toContain('models list --agent "$AGENT" --provider omniroute');
    expect(commands).not.toContain("--agent main");
  });
});
