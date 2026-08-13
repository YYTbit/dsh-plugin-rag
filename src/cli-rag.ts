#!/usr/bin/env node
/**
 * rag — local knowledge base search CLI.
 *
 * Usage:
 *   rag <query> [paths...]           Search files for relevant content
 *   rag --index [paths...]           Build and show index stats
 */

import { resolve } from 'node:path'
import { buildIndex } from './indexer.js'
import { search } from './search.js'

const args = process.argv.slice(2)

async function main(): Promise<void> {
  const isIndex = args.includes('--index')
  const paths = args.filter(a => !a.startsWith('--'))

  if (paths.length === 0) {
    console.log('Usage:')
    console.log('  rag <query> [paths...]     Search files')
    console.log('  rag --index [paths...]     Show index stats')
    console.log('')
    console.log('Default paths: current directory')
    process.exit(0)
  }

  const roots = isIndex
    ? paths.map(p => resolve(p))
    : [resolve(paths[paths.length - 1] ?? '.')]

  const query = isIndex ? '' : paths.slice(0, -1).join(' ')

  console.log(`Indexing ${roots.join(', ')}...`)
  const { docs, stats } = await buildIndex(roots)
  console.log(`Indexed ${stats.totalDocs} files, ${stats.totalTokens} unique tokens`)

  if (isIndex) {
    console.log('\nIndexed files:')
    for (const p of stats.indexedPaths.slice(0, 20)) {
      console.log('  ' + p)
    }
    if (stats.indexedPaths.length > 20) {
      console.log(`  ... and ${stats.indexedPaths.length - 20} more`)
    }
    return
  }

  if (!query) {
    console.error('Error: no query provided')
    process.exit(1)
  }

  console.log(`\nSearching for: "${query}"\n`)
  const results = search(docs, query)

  if (results.length === 0) {
    console.log('No results found.')
    return
  }

  for (const r of results) {
    console.log(`[${r.score.toFixed(1)}] ${r.relativePath}`)
    console.log(`  Matched: ${r.matchedTerms.join(', ')}`)
    console.log(`  ${r.snippet}`)
    console.log('')
  }
}

main().catch(err => {
  console.error(`Error: ${err.message}`)
  process.exit(1)
})
