import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createAgentSession } from "../src/agent.ts";
import type {
  Provider,
  ProviderTurnRequest,
  ProviderTurnResult,
} from "../src/provider.ts";
import type { Tool } from "../src/tools.ts";

class FakeProvider implements Provider {
  public readonly requests: ProviderTurnRequest[] = [];
  private turnIndex = 0;

  constructor(private readonly turns: ProviderTurnResult[]) {}

  async runTurn(request: ProviderTurnRequest): Promise<ProviderTurnResult> {
    this.requests.push(request);

    const turn = this.turns[this.turnIndex];
    this.turnIndex += 1;

    if (!turn) {
      throw new Error("Fake provider ran out of scripted turns.");
    }

    return turn;
  }
}

describe("agent loop", () => {
  test("executes tool calls and feeds summarized outputs into the next turn", async () => {
    const provider = new FakeProvider([
      {
        session: { previousResponseId: "resp_1" },
        assistantText: "",
        toolCalls: [
          {
            callId: "call_1",
            name: "echo",
            arguments: JSON.stringify({ value: "hello" }),
          },
        ],
      },
      {
        session: { previousResponseId: "resp_2" },
        assistantText: "done",
        toolCalls: [],
      },
    ]);

    const echoTool: Tool = {
      name: "echo",
      description: "Echoes the input value.",
      inputSchema: z.object({
        value: z.string(),
      }),
      async execute(args) {
        return {
          echoed: args.value,
        };
      },
    };

    const agent = createAgentSession({
      model: "fake-model",
      provider,
      tools: [echoTool],
      workspaceRoot: "/workspace",
      systemPrompt: "test prompt",
      maxToolOutputChars: 500,
    });

    const observedToolCalls: string[] = [];

    const result = await agent.runUserTurn("say hello", {
      onToolCall(call) {
        observedToolCalls.push(call.name);
      },
    });

    expect(result).toEqual({ text: "done" });
    expect(observedToolCalls).toEqual(["echo"]);
    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[0]?.input).toEqual({
      type: "user_message",
      text: "say hello",
    });
    expect(provider.requests[1]?.input.type).toBe("tool_results");

    if (provider.requests[1]?.input.type !== "tool_results") {
      throw new Error("Expected second request to contain tool results.");
    }

    expect(provider.requests[1].input.results).toEqual([
      {
        callId: "call_1",
        toolName: "echo",
        output: JSON.stringify(
          {
            ok: true,
            result: {
              echoed: "hello",
            },
          },
          null,
          2,
        ),
      },
    ]);

    expect(agent.transcript).toEqual([
      { type: "user", text: "say hello" },
      {
        type: "tool",
        callId: "call_1",
        toolName: "echo",
        arguments: JSON.stringify({ value: "hello" }),
        output: JSON.stringify(
          {
            ok: true,
            result: {
              echoed: "hello",
            },
          },
          null,
          2,
        ),
        ok: true,
      },
      { type: "assistant", text: "done" },
    ]);
  });
});
