/**
 * Document indexer for RAG.
 * Scans directories for files and builds a searchable index.
 * @module dsh-plugin-rag/indexer
 */

import { readFile, readdir, stat } from 'node:fs/promises'
import { join, extname, relative } from 'node:path'

/** Indexed document. */
export interface IndexedDoc {
  path: string
  relativePath: string
  content: string
  tokens: Map<string, number>
}

/** Index statistics. */
export interface IndexStats {
  totalDocs: number
  totalTokens: number
  indexedPaths: string[]
}

/** File extensions to index. */
const TEXT_EXTENSIONS = new Set([
  '.md', '.txt', '.ts', '.tsx', '.js', '.jsx', '.json', '.yaml', '.yml',
  '.toml', '.py', '.rs', '.go', '.java', '.c', '.cpp', '.h', '.hpp',
  '.css', '.html', '.xml', '.sh', '.bash', '.zsh', '.fish',
  '.sql', '.graphql', '.proto', '.env', '.cfg', '.ini', '.conf',
])

/** Max file size to index (100KB). */
const MAX_FILE_SIZE = 100 * 1024

/** Directories to skip. */
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'lib', '.next', '__pycache__',
  '.venv', 'venv', 'target', '.cache', '.turbo', '.parcel-cache',
])

/** Tokenize text into words. */
function tokenize(text: string): Map<string, number> {
  const tokens = new Map<string, number>()
  const words = text.toLowerCase()
    .replace(/[^a-z0-9一-鿿]+/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2)

  for (const word of words) {
    tokens.set(word, (tokens.get(word) ?? 0) + 1)
  }
  return tokens
}

/** Recursively discover indexable files. */
async function discoverFiles(root: string, maxDepth: number = 5): Promise<string[]> {
  const files: string[] = []

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return
    let entries: string[]
    try {
      entries = await readdir(dir)
    } catch {
      return
    }

    for (const entry of entries) {
      if (SKIP_DIRS.has(entry) || entry.startsWith('.')) continue
      const fullPath = join(dir, entry)
      try {
        const s = await stat(fullPath)
        if (s.isDirectory()) {
          await walk(fullPath, depth + 1)
        } else if (s.isFile() && s.size <= MAX_FILE_SIZE) {
          const ext = extname(entry).toLowerCase()
          if (TEXT_EXTENSIONS.has(ext) || entry === 'Makefile' || entry === 'Dockerfile') {
            files.push(fullPath)
          }
        }
      } catch {}
    }
  }

  await walk(root, 0)
  return files
}

/** Build an index from a list of directories. */
export async function buildIndex(roots: string[]): Promise<{ docs: IndexedDoc[]; stats: IndexStats }> {
  const docs: IndexedDoc[] = []
  const indexedPaths: string[] = []

  for (const root of roots) {
    const files = await discoverFiles(root)
    for (const file of files) {
      try {
        const content = await readFile(file, 'utf8')
        if (content.trim().length === 0) continue
        docs.push({
          path: file,
          relativePath: relative(root, file),
          content,
          tokens: tokenize(content),
        })
        indexedPaths.push(file)
      } catch {}
    }
  }

  const totalTokens = new Set(docs.flatMap(d => [...d.tokens.keys()])).size
  return {
    docs,
    stats: { totalDocs: docs.length, totalTokens, indexedPaths },
  }
}
