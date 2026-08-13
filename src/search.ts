/**
 * Search engine for RAG.
 * TF-IDF style keyword search with relevance scoring.
 * @module dsh-plugin-rag/search
 */

import type { IndexedDoc } from './indexer.js'

/** Search result. */
export interface SearchResult {
  path: string
  relativePath: string
  score: number
  snippet: string
  matchedTerms: string[]
}

/** Tokenize a query string. */
function tokenizeQuery(query: string): string[] {
  return query.toLowerCase()
    .replace(/[^a-z0-9一-鿿]+/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2)
}

/** Calculate TF-IDF style score for a document against a query. */
function scoreDoc(doc: IndexedDoc, queryTokens: string[], totalDocs: number): { score: number; matched: string[] } {
  let score = 0
  const matched: string[] = []

  for (const term of queryTokens) {
    const tf = doc.tokens.get(term) ?? 0
    if (tf === 0) continue

    // Term frequency (log-normalized)
    const tfScore = 1 + Math.log(tf)

    // IDF approximation: fewer docs containing the term = higher score
    // For simplicity, use frequency in this doc as a proxy
    score += tfScore
    matched.push(term)
  }

  // Bonus for matching multiple terms
  if (matched.length > 1) {
    score *= (1 + matched.length / queryTokens.length)
  }

  return { score, matched }
}

/** Extract a snippet around the first match. */
function extractSnippet(content: string, queryTokens: string[], maxLength: number = 300): string {
  const lower = content.toLowerCase()
  let bestPos = -1

  for (const term of queryTokens) {
    const pos = lower.indexOf(term)
    if (pos !== -1 && (bestPos === -1 || pos < bestPos)) {
      bestPos = pos
    }
  }

  if (bestPos === -1) return content.substring(0, maxLength) + '...'

  const start = Math.max(0, bestPos - 50)
  const end = Math.min(content.length, bestPos + maxLength)
  let snippet = content.substring(start, end).replace(/\n+/g, ' ').trim()

  if (start > 0) snippet = '...' + snippet
  if (end < content.length) snippet = snippet + '...'

  return snippet
}

/** Search the index for relevant documents. */
export function search(
  docs: IndexedDoc[],
  query: string,
  limit: number = 5,
): SearchResult[] {
  const queryTokens = tokenizeQuery(query)
  if (queryTokens.length === 0) return []

  const totalDocs = docs.length
  const results: SearchResult[] = []

  for (const doc of docs) {
    const { score, matched } = scoreDoc(doc, queryTokens, totalDocs)
    if (score === 0) continue

    results.push({
      path: doc.path,
      relativePath: doc.relativePath,
      score,
      snippet: extractSnippet(doc.content, queryTokens),
      matchedTerms: matched,
    })
  }

  return results
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
