import type { z } from "zod";

export interface ProviderToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodTypeAny;
}

export interface ProviderToolCall {
  callId: string;
  name: string;
  arguments: string;
}

export interface ProviderToolResult {
  callId: string;
  toolName: string;
  output: string;
}

export type ProviderTurnInput =
  | {
      type: "user_message";
      text: string;
    }
  | {
      type: "tool_results";
      results: ProviderToolResult[];
    };

export interface ProviderTurnRequest {
  model: string;
  systemPrompt?: string;
  input: ProviderTurnInput;
  tools: ProviderToolDefinition[];
}

export interface ProviderTurnResult {
  assistantText: string;
  toolCalls: ProviderToolCall[];
}

export interface Provider {
  runTurn(request: ProviderTurnRequest): Promise<ProviderTurnResult>;
}
