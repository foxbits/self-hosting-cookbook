import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { browse, formatBrowseResult } from "./browse.mjs";
import { formatToolHelp, generateSkill } from "./skill.mjs";
import { getTool, TOOLS } from "./tools.mjs";

const USAGE = `Usage:
  smart-browser tools --json
  smart-browser tools --skill [path]
  smart-browser help <tool>
  smart-browser call <tool> '<json-args>' [--raw]`;

class UsageError extends Error {}

const IMPLEMENTATIONS = {
  browse: {
    call: browse,
    format: formatBrowseResult,
  },
};

function requireKnownTool(name) {
  const tool = getTool(name);
  if (!tool) {
    const available = TOOLS.map((entry) => entry.name).join(", ");
    throw new Error(`Unknown tool: ${name} (available: ${available})`);
  }
  return tool;
}

async function handleTools(args, stdout) {
  let json = false;
  let skill = false;
  let skillPath;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--json") {
      if (json) {
        throw new UsageError("Duplicate option: --json");
      }
      json = true;
    } else if (arg === "--skill") {
      if (skill) {
        throw new UsageError("Duplicate option: --skill");
      }
      skill = true;
      const next = args[index + 1];
      if (next && !next.startsWith("-")) {
        skillPath = next;
        index += 1;
      }
    } else if (arg.startsWith("--skill=")) {
      if (skill) {
        throw new UsageError("Duplicate option: --skill");
      }
      skill = true;
      skillPath = arg.slice("--skill=".length);
      if (!skillPath) {
        throw new UsageError("--skill requires a path when using --skill=<path>");
      }
    } else {
      throw new UsageError(`Unknown option for tools: ${arg}`);
    }
  }

  if (json && skill) {
    throw new UsageError("Choose either --json or --skill");
  }
  if (!json && !skill) {
    throw new UsageError("Specify --json or --skill");
  }

  if (json) {
    stdout.write(`${JSON.stringify({ tools: TOOLS }, null, 2)}\n`);
    return;
  }

  const markdown = generateSkill();
  if (skillPath) {
    const targetPath = resolve(skillPath);
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, markdown, "utf8");
    stdout.write(`Wrote skill to ${targetPath}\n`);
    return;
  }
  stdout.write(markdown);
}

function handleHelp(args, stdout) {
  if (args.length !== 1) {
    throw new UsageError("Usage: smart-browser help <tool>");
  }
  const tool = requireKnownTool(args[0]);
  stdout.write(`${formatToolHelp(tool)}\n`);
}

async function handleCall(args, stdout) {
  let raw = false;
  const positional = [];

  for (const arg of args) {
    if (arg === "--raw") {
      raw = true;
    } else if (arg.startsWith("--")) {
      throw new UsageError(`Unknown option for call: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length !== 2) {
    throw new UsageError("Usage: smart-browser call <tool> '<json-args>' [--raw]");
  }

  const [toolName, jsonArgs] = positional;
  const tool = requireKnownTool(toolName);
  const implementation = IMPLEMENTATIONS[tool.name];
  if (!implementation) {
    throw new Error(`Tool is not implemented: ${tool.name}`);
  }

  let parsedArgs;
  try {
    parsedArgs = JSON.parse(jsonArgs);
  } catch (error) {
    throw new UsageError(`Invalid JSON arguments: ${error.message}`);
  }

  const payload = await implementation.call(parsedArgs);
  if (raw) {
    stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }

  const formatted = implementation.format(payload);
  stdout.write(formatted.endsWith("\n") ? formatted : `${formatted}\n`);
}

export async function runCli(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  try {
    const [command, ...args] = argv;
    if (!command || command === "--help" || command === "-h" || command === "help" && args.length === 0) {
      stdout.write(`${USAGE}\n`);
      return 0;
    }

    if (command === "tools") {
      await handleTools(args, stdout);
    } else if (command === "help") {
      handleHelp(args, stdout);
    } else if (command === "call") {
      await handleCall(args, stdout);
    } else {
      throw new UsageError(`Unknown command: ${command}`);
    }
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      stderr.write(`smart-browser: ${error.message}\n${USAGE}\n`);
      return 2;
    }
    const message = error instanceof Error ? error.message : String(error);
    stderr.write(`smart-browser: ${message}\n`);
    return 1;
  }
}
