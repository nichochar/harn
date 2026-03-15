import { describe, expect, test } from "bun:test";
import { OpenAIResponsesProvider } from "../src/providers/openai.ts";

describe("OpenAIResponsesProvider", () => {
  test("uses non-streaming responses.create and maps the result into the provider shape", async () => {
    const calls: unknown[] = [];

    const client = {
      responses: {
        async create(request: unknown) {
          calls.push(request);

          return {
            id: "resp_2",
            output_text: "",
            output: [
              {
                type: "function_call",
                call_id: "call_1",
                name: "list_files",
                arguments: JSON.stringify({ path: "." }),
              },
            ],
          };
        },
      },
    };

    const provider = new OpenAIResponsesProvider(client as never);

    const result = await provider.runTurn({
      model: "fake-model",
      systemPrompt: "test prompt",
      session: { previousResponseId: "resp_1" },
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
        previous_response_id: "resp_1",
        parallel_tool_calls: false,
        tools: [],
      },
    ]);

    expect(result).toEqual({
      session: {
        previousResponseId: "resp_2",
      },
      assistantText: "",
      toolCalls: [
        {
          callId: "call_1",
          name: "list_files",
          arguments: JSON.stringify({ path: "." }),
        },
      ],
    });
  });
});
