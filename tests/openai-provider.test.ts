import { describe, expect, test } from "bun:test";
import { OpenAIResponsesProvider } from "../src/providers/openai.ts";

describe("OpenAIResponsesProvider", () => {
  test("keeps previous_response_id inside the provider instance", async () => {
    const calls: unknown[] = [];
    let responseIndex = 0;

    const client = {
      responses: {
        async create(request: unknown) {
          calls.push(request);
          responseIndex += 1;

          return {
            id: `resp_${responseIndex}`,
            output_text: responseIndex === 1 ? "" : "done",
            output:
              responseIndex === 1
                ? [
                    {
                      type: "function_call",
                      call_id: "call_1",
                      name: "list_files",
                      arguments: JSON.stringify({ path: "." }),
                    },
                  ]
                : [],
          };
        },
      },
    };

    const provider = new OpenAIResponsesProvider(client as never);

    const firstResult = await provider.runTurn({
      model: "fake-model",
      systemPrompt: "test prompt",
      input: {
        type: "tool_results",
        results: [
          {
            callId: "call_0",
            toolName: "read_file",
            output: '{"ok":true}',
          },
        ],
      },
      tools: [],
    });

    const secondResult = await provider.runTurn({
      model: "fake-model",
      systemPrompt: "test prompt",
      input: {
        type: "tool_results",
        results: [
          {
            callId: "call_1",
            toolName: "list_files",
            output: '{"ok":true}',
          },
        ],
      },
      tools: [],
    });

    expect(calls).toEqual([
      {
        model: "fake-model",
        instructions: "test prompt",
        input: [
          {
            type: "function_call_output",
            call_id: "call_0",
            output: '{"ok":true}',
          },
        ],
        previous_response_id: undefined,
        parallel_tool_calls: false,
        tools: [],
      },
      {
        model: "fake-model",
        instructions: "test prompt",
        input: [
          {
            type: "function_call_output",
            call_id: "call_1",
            output: '{"ok":true}',
          },
        ],
        previous_response_id: "resp_1",
        parallel_tool_calls: false,
        tools: [],
      },
    ]);

    expect(firstResult).toEqual({
      assistantText: "",
      toolCalls: [
        {
          callId: "call_1",
          name: "list_files",
          arguments: JSON.stringify({ path: "." }),
        },
      ],
    });

    expect(secondResult).toEqual({
      assistantText: "done",
      toolCalls: [],
    });
  });
});
