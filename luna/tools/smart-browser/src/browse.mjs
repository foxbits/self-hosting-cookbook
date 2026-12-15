import { loadConfig } from "./config.mjs";

export function validateBrowseArgs(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw new Error("Arguments must be a JSON object");
  }
  const unknownKeys = Object.keys(args).filter((key) => key !== "url");
  if (unknownKeys.length > 0) {
    throw new Error(`Unknown argument(s): ${unknownKeys.join(", ")}`);
  }
  if (typeof args.url !== "string" || args.url.trim() === "") {
    throw new Error("Missing required argument: url");
  }
  const url = args.url.trim();
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error(`Invalid url: ${url}`);
  }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new Error("url must use http or https");
  }
  return { url };
}

function describeErrorPayload(payload, responseText) {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    if (typeof payload.error === "string" && payload.error.trim() !== "") {
      return payload.error.trim();
    }
    if (typeof payload.message === "string" && payload.message.trim() !== "") {
      return payload.message.trim();
    }
  }
  const trimmedText = typeof responseText === "string" ? responseText.trim() : "";
  return trimmedText ? trimmedText.slice(0, 500) : "request failed";
}

export async function browse(args, { config, fetchImpl = fetch } = {}) {
  const { url } = validateBrowseArgs(args);
  const effectiveConfig = config ?? (await loadConfig());

  const response = await fetchImpl(`${effectiveConfig.baseUrl}/v2/scrape`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${effectiveConfig.apiKey}`,
    },
    body: JSON.stringify({ url, formats: ["markdown"] }),
  });

  const responseText = await response.text();
  let payload = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    throw new Error(
      `Firecrawl scrape failed (${response.status}): ${describeErrorPayload(payload, responseText)}`,
    );
  }
  if (payload === null) {
    throw new Error("Firecrawl scrape returned invalid JSON");
  }

  return payload;
}

export function formatBrowseResult(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Firecrawl scrape returned an unexpected payload");
  }
  if (payload.success === false) {
    const detail =
      typeof payload.error === "string" && payload.error.trim() !== ""
        ? payload.error.trim()
        : "unknown error";
    throw new Error(`Firecrawl scrape failed: ${detail}`);
  }
  const markdown = payload.data?.markdown;
  if (typeof markdown !== "string") {
    throw new Error("Firecrawl scrape response did not contain data.markdown");
  }
  return markdown;
}
