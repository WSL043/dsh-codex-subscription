// File search for the phone's @-mentions: a bounded walk of a conversation folder with a small
// fuzzy matcher, answering the same shape the Codex app server does.

import { readdir } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { localFolder } from './remote-control-dsh.js'

const SKIP = new Set(['node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'target', '__pycache__', '.venv', 'venv', '.next', '.cache', 'coverage'])
const MAX_ENTRIES = 30_000
const MAX_DEPTH = 8
const BUDGET_MS = 2_000
const RESULTS = 50

/** Subsequence match with a bonus for runs, word starts and the file name; undefined when the query is not in the text. */
export function fuzzyScore(query, text) {
  const needle = query.toLowerCase()
  const needleLen = needle.length
  if (needleLen === 0) return { score: -Math.floor(Math.min(text.length, 200) / 10), indices: [] }
  const hay = text.toLowerCase()
  const firstAt = hay.indexOf(needle[0])
  if (firstAt < 0) return undefined
  const indices = new Array(needleLen)
  const nameStart = hay.lastIndexOf('/') + 1
  let at = firstAt
  let previous = -2
  let score = 0
  for (let i = 0; i < needleLen; i += 1) {
    if (i > 0) {
      at = hay.indexOf(needle[i], previous + 1)
      if (at < 0) return undefined
    }
    indices[i] = at
    let bonus = 1
    if (at === previous + 1) bonus += 5
    if (at === 0) bonus += 4
    else {
      const prevCode = hay.charCodeAt(at - 1)
      if (prevCode === 47 || prevCode === 95 || prevCode === 45 || prevCode === 46 || prevCode === 32) bonus += 4
    }
    if (at >= nameStart) bonus += 2
    score += bonus
    previous = at
  }
  return { score: score * 10 - Math.floor(Math.min(text.length, 200) / 10), indices }
}

const withinResolved = (resolvedFolder, resolvedTarget) => {
  const path = relative(resolvedFolder, resolvedTarget)
  return path === '' || (!path.startsWith('..') && !/^[A-Za-z]:/u.test(path))
}

/** Matches for `query` under each root; roots outside `folders` are ignored. */
export async function searchFiles({ roots, query, folders, now = Date.now }) {
  const found = []
  const started = now()
  let seen = 0
  const resolvedFolders = folders.map(folder => resolve(folder))
  for (const given of roots) {
    const root = localFolder(given)
    if (!root) continue
    const resolvedRoot = resolve(root)
    if (!resolvedFolders.some(folder => withinResolved(folder, resolvedRoot))) continue
    const queue = [[root, 0]]
    let head = 0
    while (head < queue.length && seen < MAX_ENTRIES && now() - started < BUDGET_MS) {
      const [folder, depth] = queue[head++]
      let entries
      try { entries = await readdir(folder, { withFileTypes: true }) } catch { continue }
      for (const entry of entries) {
        if (entry.name.startsWith('.') && entry.name !== '.github') continue
        const directory = entry.isDirectory()
        if (!directory && !entry.isFile()) continue
        seen += 1
        const path = relative(root, join(folder, entry.name)).split(sep).join('/')
        const match = query === '' ? { score: 0, indices: [] } : fuzzyScore(query, path)
        if (match) found.push({ root, path, match_type: directory ? 'directory' : 'file', file_name: entry.name, score: match.score, indices: match.indices })
        if (directory && !SKIP.has(entry.name) && depth < MAX_DEPTH) queue.push([join(folder, entry.name), depth + 1])
      }
    }
  }
  return found.sort((a, b) => b.score - a.score || a.path.length - b.path.length).slice(0, RESULTS)
}
