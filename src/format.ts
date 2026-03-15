import type { ToolExecution } from "./tools.ts";

export const DEFAULT_TOOL_OUTPUT_MAX_CHARS = 4_000;

export interface TruncateResult {
  text: string;
  truncated: boolean;
  omittedChars: number;
}

export function truncateText(
  text: string,
  maxChars: number = DEFAULT_TOOL_OUTPUT_MAX_CHARS,
): TruncateResult {
  if (text.length <= maxChars) {
    return {
      text,
      truncated: false,
      omittedChars: 0,
    };
  }

  return {
    text: text.slice(0, maxChars),
    truncated: true,
    omittedChars: text.length - maxChars,
  };
}

function renderToolPayload(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value, null, 2);
}

export function formatToolExecutionForModel(
  execution: ToolExecution,
  maxChars: number = DEFAULT_TOOL_OUTPUT_MAX_CHARS,
): string {
  const payload =
    execution.ok
      ? {
          ok: true,
          result: execution.result,
        }
      : {
          ok: false,
          error: execution.error,
        };

  const rendered = renderToolPayload(payload);
  const truncated = truncateText(rendered, maxChars);

  if (!truncated.truncated) {
    return truncated.text;
  }

  return `${truncated.text}\n\n[truncated ${truncated.omittedChars} characters]`;
}
