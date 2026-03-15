import OpenAI from "openai";
import { zodResponsesFunction } from "openai/helpers/zod";
import type { ResponseInputItem } from "openai/resources/responses/responses";
import type {
  Provider,
  ProviderSessionState,
  ProviderToolCall,
  ProviderTurnInput,
  ProviderTurnRequest,
  ProviderTurnResult,
} from "../provider.ts";

const OPENAI_PREVIOUS_RESPONSE_ID_KEY = "previousResponseId";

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

function getPreviousResponseId(session?: ProviderSessionState): string | undefined {
  const value = session?.[OPENAI_PREVIOUS_RESPONSE_ID_KEY];
  return typeof value === "string" ? value : undefined;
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
  constructor(private readonly client: OpenAI) {}

  async runTurn(request: ProviderTurnRequest): Promise<ProviderTurnResult> {
    const stream = this.client.responses.stream({
      model: request.model,
      instructions: request.systemPrompt,
      input: buildInput(request.input),
      previous_response_id: getPreviousResponseId(request.session),
      parallel_tool_calls: false,
      tools: request.tools.map((tool) =>
        zodResponsesFunction({
          name: tool.name,
          description: tool.description,
          parameters: tool.inputSchema,
        }),
      ),
    });

    let assistantText = "";

    for await (const event of stream) {
      if (event.type === "response.output_text.delta") {
        assistantText += event.delta;
        request.onTextDelta?.(event.delta);
      }
    }

    const response = await stream.finalResponse();

    return {
      session: {
        [OPENAI_PREVIOUS_RESPONSE_ID_KEY]: response.id,
      },
      assistantText,
      toolCalls: collectToolCalls(response),
    };
  }
}
