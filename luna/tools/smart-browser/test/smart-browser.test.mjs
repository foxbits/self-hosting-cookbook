import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const CLI_PATH = fileURLToPath(new URL("../smart-browser.mjs", import.meta.url));

function runCli(args, { env = {} } = {}) {
  const childEnv = { ...process.env };
  delete childEnv.FIRECRAWL_API_BASE_URL;
  delete childEnv.FIRECRAWL_API_KEY;
  delete childEnv.SMART_BROWSER_ENV_FILE;
  Object.assign(childEnv, env);

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function withMockServer(handler, run) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    const bodyText = Buffer.concat(chunks).toString("utf8");
    let body = null;
    if (bodyText) {
      try {
        body = JSON.parse(bodyText);
      } catch {
        body = bodyText;
      }
    }
    const captured = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body,
    };
    requests.push(captured);
    await handler(captured, res);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    return await run({ port: address.port, requests });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function writeEnvFile(content) {
  const dir = await mkdtemp(join(tmpdir(), "smart-browser-test-"));
  const envFile = join(dir, "smart-browser.env");
  await writeFile(envFile, content, "utf8");
  return { dir, envFile };
}

test("tools --json lists MCP-style browse definition", async () => {
  const result = await runCli(["tools", "--json"]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, "");
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.tools.length, 1);
  assert.equal(payload.tools[0].name, "browse");
  assert.match(payload.tools[0].description, /Markdown/);
  assert.match(payload.tools[0].description, /preferred way/);
  assert.match(payload.tools[0].description, /single-page applications \(SPAs\)/);
  assert.match(payload.tools[0].description, /requests, urllib, or curl/);
  assert.doesNotMatch(payload.tools[0].description, /Firecrawl|Camoufox|crw/i);
  assert.deepEqual(payload.tools[0].inputSchema.required, ["url"]);
  assert.equal(payload.tools[0].inputSchema.properties.url.type, "string");
});

test("help browse prints description and JSON schema", async () => {
  const result = await runCli(["help", "browse"]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /^browse\n/);
  assert.match(result.stdout, /Browse a web page/);
  assert.match(result.stdout, /Input schema:/);
  assert.match(result.stdout, /"url": \{/);
  assert.match(result.stdout, /"required": \[/);
});

test("help rejects unknown tools", async () => {
  const result = await runCli(["help", "missing"]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Unknown tool: missing/);
});

test("tools --skill prints SKILL.md and writes a file when given a path", async () => {
  const printed = await runCli(["tools", "--skill"]);
  assert.equal(printed.code, 0);
  assert.ok(printed.stdout.startsWith("---\nname: smart-browser\ndescription: "));
  assert.match(printed.stdout, /### `browse`/);
  assert.match(printed.stdout, /single-page applications \(SPAs\)/);
  assert.match(printed.stdout, /requests/);
  assert.match(printed.stdout, /urllib/);
  assert.match(printed.stdout, /curl/);
  assert.doesNotMatch(printed.stdout, /Firecrawl|Camoufox|crw/i);

  const { dir } = await writeEnvFile("");
  try {
    const targetPath = join(dir, "nested", "skills", "smart-browser", "SKILL.md");
    const written = await runCli(["tools", "--skill", targetPath]);
    assert.equal(written.code, 0);
    assert.match(written.stdout, /Wrote skill to /);
    assert.equal(await readFile(targetPath, "utf8"), printed.stdout);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("call browse posts the Firecrawl scrape request using values from the env file", async () => {
  const payload = {
    success: true,
    data: {
      markdown: "# Example\n\nContent from the configured scraper.",
    },
  };

  await withMockServer(
    (_request, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    },
    async ({ port, requests }) => {
      const { dir, envFile } = await writeEnvFile(
        `FIRECRAWL_API_BASE_URL=http://127.0.0.1:${port}/firecrawl/\nFIRECRAWL_API_KEY=file-secret\n`,
      );
      try {
        const result = await runCli(
          ["call", "browse", JSON.stringify({ url: "https://www.browserscan.net/" })],
          { env: { SMART_BROWSER_ENV_FILE: envFile } },
        );
        assert.equal(result.code, 0, result.stderr);
        assert.equal(result.stdout, `${payload.data.markdown}\n`);
        assert.equal(requests.length, 1);
        assert.equal(requests[0].method, "POST");
        assert.equal(requests[0].url, "/firecrawl/v2/scrape");
        assert.equal(requests[0].headers.authorization, "Bearer file-secret");
        assert.match(requests[0].headers["content-type"], /^application\/json/);
        assert.deepEqual(requests[0].body, {
          url: "https://www.browserscan.net/",
          formats: ["markdown"],
        });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});

test("call browse --raw prints the raw JSON payload", async () => {
  const payload = {
    success: true,
    data: {
      markdown: "Raw page",
      metadata: { statusCode: 200 },
    },
  };

  await withMockServer(
    (_request, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    },
    async ({ port }) => {
      const { dir, envFile } = await writeEnvFile(
        `FIRECRAWL_API_BASE_URL=http://127.0.0.1:${port}/firecrawl\nFIRECRAWL_API_KEY=raw-secret\n`,
      );
      try {
        const result = await runCli(
          ["call", "browse", JSON.stringify({ url: "https://example.com/" }), "--raw"],
          { env: { SMART_BROWSER_ENV_FILE: envFile } },
        );
        assert.equal(result.code, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), payload);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});

test("process environment can override env-file configuration", async () => {
  const payload = { success: true, data: { markdown: "Override page" } };

  await withMockServer(
    (_request, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    },
    async ({ port, requests }) => {
      const { dir, envFile } = await writeEnvFile(
        "FIRECRAWL_API_BASE_URL=http://127.0.0.1:1/wrong\nFIRECRAWL_API_KEY=file-secret\n",
      );
      try {
        const result = await runCli(
          ["call", "browse", JSON.stringify({ url: "https://example.com/" })],
          {
            env: {
              SMART_BROWSER_ENV_FILE: envFile,
              FIRECRAWL_API_BASE_URL: `http://127.0.0.1:${port}/firecrawl`,
              FIRECRAWL_API_KEY: "env-secret",
            },
          },
        );
        assert.equal(result.code, 0, result.stderr);
        assert.equal(requests[0].headers.authorization, "Bearer env-secret");
        assert.equal(result.stdout, "Override page\n");
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});

test("missing Firecrawl configuration produces a clear error", async () => {
  const result = await runCli(
    ["call", "browse", JSON.stringify({ url: "https://example.com/" })],
    { env: { SMART_BROWSER_ENV_FILE: join(tmpdir(), "missing-smart-browser.env") } },
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /FIRECRAWL_API_BASE_URL is not configured/);
  assert.equal(result.stdout, "");
});

test("HTTP errors are reported with status and error detail", async () => {
  await withMockServer(
    (_request, res) => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "engine exploded" }));
    },
    async ({ port }) => {
      const { dir, envFile } = await writeEnvFile(
        `FIRECRAWL_API_BASE_URL=http://127.0.0.1:${port}/firecrawl\nFIRECRAWL_API_KEY=secret\n`,
      );
      try {
        const result = await runCli(
          ["call", "browse", JSON.stringify({ url: "https://example.com/" })],
          { env: { SMART_BROWSER_ENV_FILE: envFile } },
        );
        assert.equal(result.code, 1);
        assert.match(result.stderr, /Firecrawl scrape failed \(500\): engine exploded/);
        assert.equal(result.stdout, "");
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});

test("success=false is an error for human output but raw output still prints the payload", async () => {
  const payload = { success: false, data: {}, error: "blocked by anti-bot wall" };

  await withMockServer(
    (_request, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    },
    async ({ port }) => {
      const { dir, envFile } = await writeEnvFile(
        `FIRECRAWL_API_BASE_URL=http://127.0.0.1:${port}/firecrawl\nFIRECRAWL_API_KEY=secret\n`,
      );
      try {
        const human = await runCli(
          ["call", "browse", JSON.stringify({ url: "https://example.com/" })],
          { env: { SMART_BROWSER_ENV_FILE: envFile } },
        );
        assert.equal(human.code, 1);
        assert.match(human.stderr, /blocked by anti-bot wall/);

        const raw = await runCli(
          ["call", "browse", JSON.stringify({ url: "https://example.com/" }), "--raw"],
          { env: { SMART_BROWSER_ENV_FILE: envFile } },
        );
        assert.equal(raw.code, 0);
        assert.deepEqual(JSON.parse(raw.stdout), payload);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
});

test("browse rejects invalid arguments", async () => {
  const invalidUrl = await runCli(["call", "browse", JSON.stringify({ url: "ftp://example.com/" })]);
  assert.equal(invalidUrl.code, 1);
  assert.match(invalidUrl.stderr, /url must use http or https/);

  const unknownArg = await runCli([
    "call",
    "browse",
    JSON.stringify({ url: "https://example.com/", extra: true }),
  ]);
  assert.equal(unknownArg.code, 1);
  assert.match(unknownArg.stderr, /Unknown argument\(s\): extra/);
});

test("invalid JSON arguments exit with usage code 2", async () => {
  const result = await runCli(["call", "browse", "{not-json"]);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Invalid JSON arguments/);
});
