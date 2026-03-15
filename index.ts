import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import OpenAI from "openai";
import { createAgentSession } from "./src/agent.ts";
import { OpenAIResponsesProvider } from "./src/providers/openai.ts";
import { createBuiltInTools } from "./src/tools.ts";

const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) {
  console.error("Missing OPENAI_API_KEY.");
  process.exit(1);
}

const workspaceRoot = process.cwd();
const model = process.env.OPENAI_MODEL ?? "gpt-5.4";

const systemPrompt = [
  "You are a concise terminal-based assistant.",
  "Use the available tools when they help, but avoid unnecessary tool calls.",
  `The workspace root is ${workspaceRoot}.`,
  "File tools are restricted to the workspace root.",
  "If a tool result is truncated, ask for a narrower follow-up when needed.",
].join("\n");

const agent = createAgentSession({
  model,
  provider: new OpenAIResponsesProvider(new OpenAI({ apiKey })),
  systemPrompt,
  tools: createBuiltInTools(),
  workspaceRoot,
});

const rl = createInterface({ input, output });

console.log(`agent-loop`);
console.log(`model: ${model}`);
console.log(`workspace: ${workspaceRoot}`);
console.log(`type /exit to quit`);

while (true) {
  const line = await rl.question("\n> ");
  const trimmed = line.trim();

  if (!trimmed) {
    continue;
  }

  if (trimmed === "/exit" || trimmed === "exit") {
    break;
  }

  let wroteAssistantText = false;

  process.stdout.write("\nassistant> ");

  const result = await agent.runUserTurn(trimmed, {
    onAssistantTextDelta(delta) {
      wroteAssistantText = true;
      process.stdout.write(delta);
    },
    onToolCall(call) {
      if (wroteAssistantText) {
        process.stdout.write("\n");
      }

      process.stdout.write(`[tool:${call.name}] ${call.arguments}\n`);
      wroteAssistantText = false;
      process.stdout.write("assistant> ");
    },
  });

  if (!wroteAssistantText && result.text.length === 0) {
    process.stdout.write("(no output)");
  }

  process.stdout.write("\n");
}

rl.close();
