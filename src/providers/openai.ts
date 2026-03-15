import OpenAI from "openai";
import { zodResponsesFunction } from "openai/helpers/zod";
import type { ResponseInputItem } from "openai/resources/responses/responses";
import type {
  Provider,
  ProviderToolCall,
  ProviderTurnInput,
  ProviderTurnRequest,
  ProviderTurnResult,
} from "../provider.ts";

function buildInput(input: ProviderTurnInput): string | Array<ResponseInputItem> {
  if (input.type === "user_message") {
    return input.text;
  }

  return input.results.map((result) => ({
    type: "function_call_output",
    call_id: result.callId,
    output: result.output,
  }));
}

function collectToolCalls(response: { output: Array<{ type: string }> }): ProviderToolCall[] {
  const toolCalls: ProviderToolCall[] = [];

  for (const item of response.output) {
    if (item.type !== "function_call") {
      continue;
    }

    const functionCall = item as {
      call_id: string;
      name: string;
      arguments: string;
    };

    toolCalls.push({
      callId: functionCall.call_id,
      name: functionCall.name,
      arguments: functionCall.arguments,
    });
  }

  return toolCalls;
}

export class OpenAIResponsesProvider implements Provider {
  private previousResponseId: string | undefined;

  constructor(private readonly client: OpenAI) {}

  async runTurn(request: ProviderTurnRequest): Promise<ProviderTurnResult> {
    const response = await this.client.responses.create({
      model: request.model,
      instructions: request.systemPrompt,
      input: buildInput(request.input),
      previous_response_id: this.previousResponseId,
      parallel_tool_calls: false,
      tools: request.tools.map((tool) =>
        zodResponsesFunction({
          name: tool.name,
          description: tool.description,
          parameters: tool.inputSchema,
        }),
      ),
    });

    this.previousResponseId = response.id;

    return {
      assistantText: response.output_text,
      toolCalls: collectToolCalls(response),
    };
  }
}
