import { readFile } from "node:fs/promises";

export const DEFAULT_ENV_FILE = "/etc/smart-browser/smart-browser.env";

export function parseEnvFile(text) {
  const values = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const assignment = line.startsWith("export ") ? line.slice(7).trim() : line;
    const equalsAt = assignment.indexOf("=");
    if (equalsAt <= 0) {
      continue;
    }
    const key = assignment.slice(0, equalsAt).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    let value = assignment.slice(equalsAt + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

export async function loadConfig({ env = process.env } = {}) {
  const envFile = env.SMART_BROWSER_ENV_FILE?.trim() || DEFAULT_ENV_FILE;
  let fileValues = {};
  try {
    fileValues = parseEnvFile(await readFile(envFile, "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT") {
      throw new Error(`Cannot read ${envFile}: ${error.message}`);
    }
  }

  const lookup = (key) => {
    const fromEnv = env[key];
    if (typeof fromEnv === "string" && fromEnv.trim() !== "") {
      return fromEnv.trim();
    }
    const fromFile = fileValues[key];
    return typeof fromFile === "string" ? fromFile.trim() : "";
  };

  const baseUrl = lookup("FIRECRAWL_API_BASE_URL");
  const apiKey = lookup("FIRECRAWL_API_KEY");

  if (!baseUrl) {
    throw new Error(
      `FIRECRAWL_API_BASE_URL is not configured (set it in ${envFile} or the environment)`,
    );
  }
  if (!apiKey) {
    throw new Error(
      `FIRECRAWL_API_KEY is not configured (set it in ${envFile} or the environment)`,
    );
  }

  let parsedBaseUrl;
  try {
    parsedBaseUrl = new URL(baseUrl);
  } catch {
    throw new Error("FIRECRAWL_API_BASE_URL must be a valid HTTP(S) URL");
  }
  if (!["http:", "https:"].includes(parsedBaseUrl.protocol)) {
    throw new Error("FIRECRAWL_API_BASE_URL must use http or https");
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    envFile,
  };
}
