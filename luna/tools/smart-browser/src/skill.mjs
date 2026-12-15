import { TOOLS } from "./tools.mjs";

const SKILL_NAME = "smart-browser";
const SKILL_DESCRIPTION =
  "Fetch web pages as Markdown, including JavaScript-rendered single-page applications (SPAs), instead of using HTTP clients such as requests, urllib, or curl.";

export function formatToolHelp(tool) {
  return `${tool.name}\n\n${tool.description}\n\nInput schema:\n${JSON.stringify(tool.inputSchema, null, 2)}`;
}

function formatSkillTool(tool) {
  return `### \`${tool.name}\`\n\n${tool.description}\n\nInput schema:\n\n\`\`\`json\n${JSON.stringify(tool.inputSchema, null, 2)}\n\`\`\``;
}

export function generateSkill() {
  return `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

# Smart Browser

Use \`smart-browser\` from Open Terminal when you need to fetch a web page for reading or for a script. It returns page content as Markdown, renders JavaScript, and supports single-page applications (SPAs). This is the preferred way to browse web pages, so use it instead of standard HTTP clients such as \`requests\`, \`urllib\`, \`curl\`, or similar libraries.

## When to use

- You need the content of an HTTP(S) page as Markdown.
- The page is a JavaScript-rendered single-page application (SPA).
- You want to fetch pages from code, parse or filter the result locally, and return only the useful summary to the chat.

## Available tools

${TOOLS.map(formatSkillTool).join("\n\n")}

## Commands

\`\`\`bash
smart-browser tools --json
smart-browser help browse
smart-browser call browse '{"url":"https://example.com"}'
smart-browser call browse '{"url":"https://example.com"}' --raw
smart-browser tools --skill
smart-browser tools --skill /path/to/SKILL.md
\`\`\`

## Calling from code

Use \`--raw\` to get the JSON payload (\`data.markdown\` holds the Markdown) and parse it in code:

\`\`\`python
import json
import subprocess


def browse(url):
    result = subprocess.run(
        ["smart-browser", "call", "browse", json.dumps({"url": url}), "--raw"],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(result.stdout)


page = browse("https://example.com")
print(page["data"]["markdown"][:2000])
\`\`\`

## Rules

- Only HTTP and HTTPS URLs are accepted.
- Never print or inspect the tool's credentials or configuration; the CLI handles authentication.
- Print only the extracted content you need, not the full page, when working in chat.
- Check the exit status; errors are written to stderr.
`;
}
