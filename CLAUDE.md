# agent-loop

Experimental playground for building simple agent harnesses on top of the OpenAI API (TypeScript).

## Stack

- **Runtime / package manager:** Bun (use `bun` instead of node/npm/npx)
- **Language:** TypeScript (strict mode)
- **Key dependency:** `openai` SDK

## Commands

- Run a file: `bun <file.ts>`
- Install deps: `bun install`
- Add a dep: `bun add <pkg>`

## Conventions

- Entry point: `index.ts`
- Keep things minimal — this is a scratch/experimentation repo
- OpenAI client reads `OPENAI_API_KEY` from env (bun auto-loads `.env`)
