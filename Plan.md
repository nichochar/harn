# Agent Loop Plan

## Goal

Build a very simple terminal-based agentic loop in TypeScript, inspired by the shape of Claude Code but intentionally much more barebones. It should use OpenAI models, support a small local tool system, and evolve incrementally with clean abstractions.

## Current Repo Snapshot

- Runtime is Bun.
- Language is strict TypeScript.
- OpenAI SDK is already installed.
- Existing repo contents are disposable scaffolding.

## Working Principles

- Keep the first version narrow and legible.
- Prefer plain data structures over frameworks.
- Separate the loop, provider integration, tool execution, and transcript state concerns.
- Add abstractions only when the next increment needs them.
- Keep provider abstraction thin: enough to swap implementations later, not enough to invent a framework.
- Stick to stdin/stdout for now. No TUI work unless the loop itself is already solid.

## Proposed Increments

### Phase 0: Thin provider wrapper + baseline chat loop

Goal: one-turn and then multi-turn terminal chat with full-turn responses.

Deliverables:

- Define a small provider interface for "send turn input, receive assistant text plus tool calls".
- Add an OpenAI implementation backed by the Responses API.
- Read user input from the terminal.
- Persist in-memory conversation history for the current session.
- Print assistant text to stdout after each completed turn.
- Keep the code path small enough to read in one sitting.

### Phase 1: Tool contract

Goal: introduce a minimal tool abstraction without adding agent complexity yet.

Deliverables:

- Define a `Tool` shape with:
  - name
  - description
  - zod input schema
  - executor
- Create a local toolbox registry.
- Add the first read-only local tools:
  - `list_files`
  - `read_file`

### Phase 2: Native tool-calling loop

Goal: let the model request tools, execute them locally, summarize results, and continue.

Deliverables:

- OpenAI provider exposes native tool-calling through the same provider boundary.
- Assistant turn can yield either text or tool calls.
- Tool calls execute locally in sequence.
- Tool results are summarized/truncated into a clean payload before being sent back into the next model turn.
- Loop continues until the assistant returns a final user-facing response.

### Phase 3: JSON search tools

Goal: extend the harness toward the next real use case: searching large local JSON files.

Possible additions:

- `find_json_paths`
- `query_json_values`
- file-scoped search tools with explicit size limits and truncation rules
- result summarizers that keep the next model turn small enough to stay useful

### Phase 4: CLI polish

Goal: make the harness nicer to use without turning it into a TUI project.

Possible additions:

- Clear tool banners in stdout.
- Small command set like `/exit` or `/help`.
- Better error handling and retry boundaries.
- Basic config for model selection.

## Suggested Initial Architecture

Keep this to a few files once implementation starts:

- `index.ts`
  - process startup and REPL wiring
- `src/agent.ts`
  - outer loop orchestration
- `src/provider.ts`
  - shared provider types
- `src/providers/openai.ts`
  - OpenAI Responses API implementation
- `src/tools.ts`
  - shared tool types and registry
- `src/format.ts`
  - truncation / summarization helpers for tool results
- `src/schema.ts`
  - helpers for turning tool schemas into provider-facing definitions if needed

This is a suggestion, not a commitment. We should stop earlier if one file is still clearer.

## Discoveries And Surprises

- The repo is already aligned with the target stack: Bun + TypeScript + OpenAI SDK.
- The existing code can be treated as disposable scaffolding, so we do not need to preserve the current `index.ts` experiment.
- There is no existing `src/` structure yet, which is useful because we can introduce structure only when needed.
- The first concrete use case is read-only repo exploration, which makes the initial tool set much simpler and safer.
- A later target use case is searching large local JSON files, so output sizing and summarization need to be part of the design early.
- The initial filesystem boundary should be the current workspace root so tool behavior is predictable and easy to reason about.
- For this repo, streaming adds callback and event-handling complexity without changing the core tool loop very much, because tool execution still happens after a completed response.
- The SDK also ships `zodResponsesFunction(...)`, so zod can stay the source of truth for tool schemas without hand-writing JSON Schema glue.

## Decision Log

- 2026-03-14: Use OpenAI as the provider of choice.
- 2026-03-14: Use native OpenAI tool calling rather than a hand-rolled JSON protocol.
- 2026-03-14: Keep the project terminal-based.
- 2026-03-14: Keep the terminal experience to plain stdin/stdout for now; no TUI.
- 2026-03-14: Keep the build incremental and oriented toward learning, not framework completeness.
- 2026-03-14: Tool execution should happen locally, and subsequent model turns should receive a summary of tool results.
- 2026-03-14: Existing repo contents may be replaced if that yields a cleaner implementation.
- 2026-03-14: Introduce a thin provider abstraction so OpenAI is the first implementation, not a hard-coded assumption everywhere.
- 2026-03-14: Session state will stay in memory for the first version.
- 2026-03-14: Initial tool set is read-only: `list_files` and `read_file`.
- 2026-03-14: `run_command` is explicitly out of scope for the first milestone.
- 2026-03-14: A later milestone should add tools for searching large local JSON files.
- 2026-03-14: `zod` is acceptable for tool input validation in v1.
- 2026-03-14: File tools should be restricted to the current workspace root; parent traversal and absolute paths outside the workspace should be rejected in v1.
- 2026-03-14: The provider instance should own OpenAI `previous_response_id` continuation state internally rather than leaking provider session blobs through the agent loop.
- 2026-03-14: Tool outputs should be summarized with a generic JSON-based formatter first, then truncated by character count before the next model turn.
- 2026-03-14: Remove streaming from milestone 1; keep the provider turn-based until a stronger UX need appears.

## Open Questions

1. For tool results, do we want a single generic truncation strategy at first, or per-tool formatters from day one?
2. When we get to JSON search tools, should they target a specific JSON shape from the first problem, or stay generic?

## Implementation Notes

- `zod` should be the source of truth for tool inputs.
- If provider-facing tool schemas need JSON Schema, we should adapt from the zod definitions instead of maintaining two parallel definitions by hand.
- The first truncation pass can be generic unless the read-only tools immediately show that per-tool formatting is clearer.
- `list_files` and `read_file` should resolve paths relative to the workspace root and reject anything that escapes that boundary.
- One provider instance should map to one conversation for now; continuation state is internal to the provider implementation.

## Concrete First Milestone

Build this first:

1. Replace the disposable `index.ts` experiment with a simple stdin/stdout REPL.
2. Add a thin provider interface and one OpenAI Responses implementation.
3. Keep session history in memory only.
4. Add a tiny tool registry with `list_files` and `read_file`.
5. Implement a sequential loop:
   - send user turn
   - receive a completed assistant turn
   - if tool calls are requested, execute them
   - summarize/truncate the results
   - send them back through the provider
   - continue until a final assistant response is produced

This gives us the core harness without shell execution, persistence, or UI distractions.

## Milestone 1 Checklist

- [x] Replace the disposable entrypoint with a stdin/stdout REPL.
- [x] Add a thin provider interface for full-turn text and tool-call turns.
- [x] Implement an OpenAI Responses provider behind that interface.
- [x] Define a `Tool` contract backed by `zod`.
- [x] Add a toolbox registry with `list_files` and `read_file`.
- [x] Enforce workspace-root path resolution for file tools.
- [x] Add generic truncation helpers for tool outputs.
- [x] Implement the sequential agent loop:
  - [x] send the user message plus prior conversation
  - [x] receive completed assistant text
  - [x] collect native tool calls
  - [x] execute tools locally
  - [x] feed summarized tool outputs into the next provider turn
  - [x] stop when the assistant produces a final response without tool calls
- [x] Add tests for:
  - [x] workspace path boundary enforcement
  - [x] `list_files`
  - [x] `read_file`
  - [x] tool output truncation
  - [x] loop behavior around tool-call execution using a fake provider
