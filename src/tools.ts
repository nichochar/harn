import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { ZodError, z } from "zod";

const MAX_LIST_FILES_ENTRIES = 200;
const MAX_READ_FILE_LINES = 200;

export interface ToolContext {
  workspaceRoot: string;
}

export interface Tool<
  Schema extends z.ZodTypeAny = z.ZodTypeAny,
  Result = unknown,
> {
  name: string;
  description: string;
  inputSchema: Schema;
  execute(args: z.infer<Schema>, context: ToolContext): Promise<Result>;
}

export type ToolRegistry = Tool[];

export interface ToolCall {
  callId: string;
  name: string;
  arguments: string;
}

export type ToolExecution =
  | {
      ok: true;
      callId: string;
      toolName: string;
      result: unknown;
    }
  | {
      ok: false;
      callId: string;
      toolName: string;
      error: string;
    };

function isPathInsideWorkspace(workspaceRoot: string, candidatePath: string): boolean {
  const relativePath = path.relative(workspaceRoot, candidatePath);
  return relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath));
}

export function resolveWorkspacePath(workspaceRoot: string, inputPath: string): string {
  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(workspaceRoot, inputPath);

  if (!isPathInsideWorkspace(workspaceRoot, resolvedPath)) {
    throw new Error(`Path "${inputPath}" is outside the workspace root.`);
  }

  return resolvedPath;
}

function toWorkspaceRelativePath(workspaceRoot: string, absolutePath: string): string {
  const relativePath = path.relative(workspaceRoot, absolutePath);
  if (relativePath === "") {
    return ".";
  }

  return relativePath.split(path.sep).join("/");
}

function formatValidationError(error: ZodError): string {
  return error.issues.map((issue) => issue.message).join("; ");
}

async function listDirectoryEntries(
  workspaceRoot: string,
  directoryPath: string,
  recursive: boolean,
  maxEntries: number,
): Promise<{
  entries: Array<{ path: string; type: "directory" | "file" | "other" }>;
  truncated: boolean;
}> {
  const entries: Array<{ path: string; type: "directory" | "file" | "other" }> = [];
  const pendingDirectories = [directoryPath];
  let truncated = false;

  while (pendingDirectories.length > 0 && !truncated) {
    const currentDirectory = pendingDirectories.shift();

    if (!currentDirectory) {
      break;
    }

    const directoryEntries = await readdir(currentDirectory, { withFileTypes: true });
    directoryEntries.sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of directoryEntries) {
      const absoluteEntryPath = path.join(currentDirectory, entry.name);
      const type = entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "other";

      entries.push({
        path: toWorkspaceRelativePath(workspaceRoot, absoluteEntryPath),
        type,
      });

      if (entries.length >= maxEntries) {
        truncated = true;
        break;
      }

      if (recursive && entry.isDirectory()) {
        pendingDirectories.push(absoluteEntryPath);
      }
    }
  }

  return { entries, truncated };
}

const listFilesInputSchema = z.object({
  path: z.string().default("."),
  recursive: z.boolean().default(false),
  maxEntries: z.number().int().min(1).max(MAX_LIST_FILES_ENTRIES).default(100),
});

const readFileInputSchema = z
  .object({
    path: z.string().min(1),
    startLine: z.number().int().min(1).default(1),
    endLine: z.number().int().min(1).default(MAX_READ_FILE_LINES),
  })
  .superRefine((value, ctx) => {
    if (value.endLine < value.startLine) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "endLine must be greater than or equal to startLine.",
      });
    }

    if (value.endLine - value.startLine + 1 > MAX_READ_FILE_LINES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `read_file can read at most ${MAX_READ_FILE_LINES} lines at a time.`,
      });
    }
  });

export function createListFilesTool(): Tool<typeof listFilesInputSchema> {
  return {
    name: "list_files",
    description: "List files and directories inside the workspace.",
    inputSchema: listFilesInputSchema,
    async execute(args, context) {
      const absolutePath = resolveWorkspacePath(context.workspaceRoot, args.path);
      const stats = await stat(absolutePath);

      if (!stats.isDirectory()) {
        throw new Error(`Path "${args.path}" is not a directory.`);
      }

      const result = await listDirectoryEntries(
        context.workspaceRoot,
        absolutePath,
        args.recursive,
        args.maxEntries,
      );

      return {
        path: toWorkspaceRelativePath(context.workspaceRoot, absolutePath),
        recursive: args.recursive,
        entries: result.entries,
        truncated: result.truncated,
      };
    },
  };
}

function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  if (normalized.endsWith("\n")) {
    lines.pop();
  }

  return lines;
}

export function createReadFileTool(): Tool<typeof readFileInputSchema> {
  return {
    name: "read_file",
    description: "Read a file inside the workspace, optionally by line range.",
    inputSchema: readFileInputSchema,
    async execute(args, context) {
      const absolutePath = resolveWorkspacePath(context.workspaceRoot, args.path);
      const stats = await stat(absolutePath);

      if (!stats.isFile()) {
        throw new Error(`Path "${args.path}" is not a file.`);
      }

      const content = await readFile(absolutePath, "utf8");
      const lines = splitLines(content);
      const safeEndLine = Math.min(args.endLine, lines.length);
      const visibleLines = lines.slice(args.startLine - 1, safeEndLine);

      return {
        path: toWorkspaceRelativePath(context.workspaceRoot, absolutePath),
        startLine: args.startLine,
        endLine: safeEndLine,
        totalLines: lines.length,
        truncated: safeEndLine < lines.length,
        content: visibleLines.join("\n"),
      };
    },
  };
}

export function createBuiltInTools(): ToolRegistry {
  return [createListFilesTool(), createReadFileTool()];
}

export async function executeToolCall(
  tools: ToolRegistry,
  call: ToolCall,
  context: ToolContext,
): Promise<ToolExecution> {
  const tool = tools.find((candidate) => candidate.name === call.name);

  if (!tool) {
    return {
      ok: false,
      callId: call.callId,
      toolName: call.name,
      error: `Unknown tool "${call.name}".`,
    };
  }

  let parsedArguments: unknown;

  try {
    parsedArguments = JSON.parse(call.arguments);
  } catch {
    return {
      ok: false,
      callId: call.callId,
      toolName: call.name,
      error: "Tool arguments were not valid JSON.",
    };
  }

  try {
    const validatedArguments = tool.inputSchema.parse(parsedArguments);
    const result = await tool.execute(validatedArguments, context);

    return {
      ok: true,
      callId: call.callId,
      toolName: call.name,
      result,
    };
  } catch (error) {
    if (error instanceof ZodError) {
      return {
        ok: false,
        callId: call.callId,
        toolName: call.name,
        error: formatValidationError(error),
      };
    }

    return {
      ok: false,
      callId: call.callId,
      toolName: call.name,
      error: error instanceof Error ? error.message : "Unknown tool execution error.",
    };
  }
}
