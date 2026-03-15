import { DEFAULT_TOOL_OUTPUT_MAX_CHARS, formatToolExecutionForModel } from "./format.ts";
import type {
  Provider,
  ProviderSessionState,
  ProviderToolCall,
  ProviderToolResult,
  ProviderTurnInput,
} from "./provider.ts";
import { executeToolCall, type ToolExecution, type ToolRegistry } from "./tools.ts";

export type TranscriptEntry =
  | {
      type: "user";
      text: string;
    }
  | {
      type: "assistant";
      text: string;
    }
  | {
      type: "tool";
      callId: string;
      toolName: string;
      arguments: string;
      output: string;
      ok: boolean;
    };

export interface AgentCallbacks {
  onAssistantTextDelta?: (delta: string) => void;
  onToolCall?: (call: ProviderToolCall) => void;
  onToolResult?: (result: {
    call: ProviderToolCall;
    execution: ToolExecution;
    output: string;
  }) => void;
}

export interface AgentConfig {
  model: string;
  systemPrompt?: string;
  provider: Provider;
  tools: ToolRegistry;
  workspaceRoot: string;
  maxToolOutputChars?: number;
}

export interface AgentTurnResult {
  text: string;
}

export interface AgentSession {
  readonly transcript: TranscriptEntry[];
  runUserTurn(text: string, callbacks?: AgentCallbacks): Promise<AgentTurnResult>;
}

export function createAgentSession(config: AgentConfig): AgentSession {
  const transcript: TranscriptEntry[] = [];
  let providerSession: ProviderSessionState | undefined;

  return {
    get transcript() {
      return transcript;
    },
    async runUserTurn(text, callbacks = {}) {
      transcript.push({
        type: "user",
        text,
      });

      const assistantMessages: string[] = [];
      let pendingInput: ProviderTurnInput = {
        type: "user_message",
        text,
      };

      while (true) {
        const turn = await config.provider.runTurn({
          model: config.model,
          systemPrompt: config.systemPrompt,
          session: providerSession,
          input: pendingInput,
          tools: config.tools,
          onTextDelta: callbacks.onAssistantTextDelta,
        });

        providerSession = turn.session;

        if (turn.assistantText.length > 0) {
          transcript.push({
            type: "assistant",
            text: turn.assistantText,
          });
          assistantMessages.push(turn.assistantText);
        }

        if (turn.toolCalls.length === 0) {
          return {
            text: assistantMessages.join(""),
          };
        }

        const toolResults: ProviderToolResult[] = [];

        for (const call of turn.toolCalls) {
          callbacks.onToolCall?.(call);

          const execution = await executeToolCall(config.tools, call, {
            workspaceRoot: config.workspaceRoot,
          });

          const output = formatToolExecutionForModel(
            execution,
            config.maxToolOutputChars ?? DEFAULT_TOOL_OUTPUT_MAX_CHARS,
          );

          transcript.push({
            type: "tool",
            callId: call.callId,
            toolName: call.name,
            arguments: call.arguments,
            output,
            ok: execution.ok,
          });

          callbacks.onToolResult?.({
            call,
            execution,
            output,
          });

          toolResults.push({
            callId: call.callId,
            toolName: call.name,
            output,
          });
        }

        pendingInput = {
          type: "tool_results",
          results: toolResults,
        };
      }
    },
  };
}
