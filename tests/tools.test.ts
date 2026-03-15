import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { formatToolExecutionForModel } from "../src/format.ts";
import {
  createListFilesTool,
  createReadFileTool,
  executeToolCall,
  resolveWorkspacePath,
} from "../src/tools.ts";

const tempDirectories: string[] = [];

async function makeWorkspace(): Promise<string> {
  const workspace = await mkdtemp(path.join(tmpdir(), "agent-loop-"));
  tempDirectories.push(workspace);
  return workspace;
}

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

describe("resolveWorkspacePath", () => {
  test("allows paths inside the workspace", async () => {
    const workspace = await makeWorkspace();
    const target = resolveWorkspacePath(workspace, "nested/file.txt");

    expect(target).toBe(path.join(workspace, "nested/file.txt"));
  });

  test("rejects parent traversal outside the workspace", async () => {
    const workspace = await makeWorkspace();

    expect(() => resolveWorkspacePath(workspace, "../outside.txt")).toThrow(
      'Path "../outside.txt" is outside the workspace root.',
    );
  });
});

describe("file tools", () => {
  test("list_files returns directory entries", async () => {
    const workspace = await makeWorkspace();
    await mkdir(path.join(workspace, "src"));
    await writeFile(path.join(workspace, "README.md"), "# hello\n");

    const execution = await executeToolCall(
      [createListFilesTool()],
      {
        callId: "call_1",
        name: "list_files",
        arguments: JSON.stringify({ path: ".", maxEntries: 10 }),
      },
      { workspaceRoot: workspace },
    );

    expect(execution.ok).toBe(true);

    if (!execution.ok) {
      throw new Error("Expected list_files to succeed.");
    }

    expect(execution.result).toEqual({
      path: ".",
      recursive: false,
      entries: [
        { path: "README.md", type: "file" },
        { path: "src", type: "directory" },
      ],
      truncated: false,
    });
  });

  test("read_file returns the requested line range", async () => {
    const workspace = await makeWorkspace();
    await writeFile(path.join(workspace, "notes.txt"), "one\ntwo\nthree\nfour\n");

    const execution = await executeToolCall(
      [createReadFileTool()],
      {
        callId: "call_2",
        name: "read_file",
        arguments: JSON.stringify({ path: "notes.txt", startLine: 2, endLine: 3 }),
      },
      { workspaceRoot: workspace },
    );

    expect(execution.ok).toBe(true);

    if (!execution.ok) {
      throw new Error("Expected read_file to succeed.");
    }

    expect(execution.result).toEqual({
      path: "notes.txt",
      startLine: 2,
      endLine: 3,
      totalLines: 4,
      truncated: true,
      content: "two\nthree",
    });
  });
});

describe("tool output formatting", () => {
  test("truncates oversized tool payloads", () => {
    const output = formatToolExecutionForModel(
      {
        ok: true,
        callId: "call_3",
        toolName: "read_file",
        result: {
          content: "x".repeat(120),
        },
      },
      60,
    );

    expect(output).toContain("[truncated ");
    expect(output.length).toBeGreaterThan(60);
  });
});
