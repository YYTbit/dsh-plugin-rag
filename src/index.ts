/**
 * RAG (Retrieval-Augmented Generation) Plugin for DeepSeek Harness.
 *
 * Local knowledge base search: indexes project files and injects
 * relevant context into the system prompt based on the current task.
 *
 * @module dsh-plugin-rag
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { buildIndex } from './indexer.js'
import { search } from './search.js'
import type { IndexedDoc } from './indexer.js'

export const name = 'rag'
export const inject = ["systemPrompt"]

export interface Config {
  /** Paths to index. Defaults to current working directory. */
  indexPaths?: string[]
  /** Maximum results to inject into context. Default: 3. */
  maxResults?: number
  /** Maximum bytes of context injection. Default: 4096. */
  maxBytes?: number
  /** Enable automatic context injection. Default: true. */
  enableInjection?: boolean
  /** Enable the RAG skill. Default: true. */
  enableSkill?: boolean
}

const SKILL_CONTENT = `---
name: rag
description: >-
  Search local project files for relevant context. Use when you need to find
  code, documentation, or configuration related to the current task. Searches
  markdown, code, config files across the project.
---

# RAG - Local Knowledge Base

Search project files for relevant context using keyword search.

## When to use

- "Find code related to X"
- "Search for documentation about X"
- "What files mention X?"
- Before starting a task, to find relevant existing code
- When you need context from files you haven't read yet

## How it works

1. The plugin indexes project files (markdown, code, configs)
2. When you search, it finds the most relevant files
3. Results include file paths, relevance scores, and snippets

## CLI

\\\`\\\`\\\`bash
rag <query> [path]        # Search for relevant files
rag --index [path]        # Show index stats
\\\`\\\`\\\`
`

/** Cached index. */
let cachedDocs: IndexedDoc[] | null = null
let cachedRoots: string[] | null = null

/** Get or build the index. */
async function getDocs(roots: string[]): Promise<IndexedDoc[]> {
  // Simple cache: rebuild if roots changed
  const rootsKey = roots.join('|')
  if (cachedDocs && cachedRoots?.join('|') === rootsKey) {
    return cachedDocs
  }
  const { docs } = await buildIndex(roots)
  cachedDocs = docs
  cachedRoots = roots
  return docs
}

export function apply(ctx: any, config: Config = {}): void {
  const indexPaths = config.indexPaths ?? [process.cwd()]
  const maxResults = config.maxResults ?? 3
  const maxBytes = config.maxBytes ?? 4096
  const enableInjection = config.enableInjection !== false
  const enableSkill = config.enableSkill !== false

  // Inject RAG skill
  if (enableSkill && ctx.systemPrompt?.section) {
    ctx.systemPrompt.section({
      name: 'rag:skill',
      order: 169,
      text: SKILL_CONTENT,
    })
  }

  // Inject relevant context based on recent conversation
  if (enableInjection && ctx.systemPrompt?.context) {
    ctx.systemPrompt.context({
      name: 'rag:context',
      order: 140,
      text: async () => {
        try {
          // Only inject if we have a reasonable index
          const docs = await getDocs(indexPaths)
          if (docs.length === 0) return ''

          // Simple heuristic: inject index stats so agent knows what's available
          const lines = [
            '# Project Knowledge Base',
            `${docs.length} files indexed across ${indexPaths.length} root(s).`,
            'Use the rag skill or CLI to search for relevant context.',
          ]
          return lines.join('\n')
        } catch {
          return ''
        }
      },
    })
  }

  // Register shell environment
  if (ctx.shellEnv?.register) {
    ctx.shellEnv.register({
      name: 'rag',
      variables: {
        'DSH_RAG_PATHS': { description: 'Indexed paths for RAG search' },
      },
      resolve() {
        return { 'DSH_RAG_PATHS': indexPaths.join(':') }
      },
    })
  }
}

export { buildIndex } from './indexer.js'
export { search } from './search.js'
export default { name, inject, apply }
