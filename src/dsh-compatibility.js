const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/
const PARSED_CACHE = new Map()
const RANGE_CACHE = new Map()

function parseVersionCached(version) {
  let cached = PARSED_CACHE.get(version)
  if (cached) return cached
  const match = VERSION_RE.exec(version)
  if (match === null) throw new Error(`invalid semantic version: ${version}`)
  cached = {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split('.').map(value => (/^\d+$/.test(value) ? Number(value) : value)) : [],
  }
  if (PARSED_CACHE.size >= 256) PARSED_CACHE.delete(PARSED_CACHE.keys().next().value)
  PARSED_CACHE.set(version, cached)
  return cached
}

export function parseVersion(version) {
  const cached = parseVersionCached(version)
  return { core: cached.core.slice(), prerelease: cached.prerelease.slice() }
}

function compareParsed(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a.core[index] !== b.core[index]) return a.core[index] - b.core[index]
  }
  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    return a.prerelease.length === b.prerelease.length ? 0 : a.prerelease.length === 0 ? 1 : -1
  }
  const length = Math.max(a.prerelease.length, b.prerelease.length)
  for (let index = 0; index < length; index += 1) {
    const av = a.prerelease[index]
    const bv = b.prerelease[index]
    if (av === undefined || bv === undefined) return av === bv ? 0 : av === undefined ? -1 : 1
    if (av === bv) continue
    if (typeof av === 'number' && typeof bv === 'number') return av - bv
    if (typeof av === 'number') return -1
    if (typeof bv === 'number') return 1
    return av < bv ? -1 : 1
  }
  return 0
}

export function compareVersions(left, right) {
  if (left === right) {
    parseVersionCached(left)
    return 0
  }
  return compareParsed(parseVersionCached(left), parseVersionCached(right))
}

export function dshCompatibilityRange(manifest) {
  const range = manifest?.engines?.dsh ?? manifest?.peerDependencies?.['@deepseek-ai/dsh-llm']
  return typeof range === 'string' ? range : ''
}

// An accepted preview admits the rest of that release, including its RCs and final.
export function dshReleaseRange(version) {
  const { core } = parseVersionCached(version)
  return `>=${version} <${core[0]}.${core[1]}.${core[2] + 1}-0`
}

function compileRange(range) {
  let compiled = RANGE_CACHE.get(range)
  if (compiled) return compiled
  const exact = new Set()
  const intervals = []
  const floors = []
  for (const term of range.split('||')) {
    const clause = term.trim()
    if (!clause) continue
    const interval = /^>=(\S+) <(\S+)$/u.exec(clause)
    const floor = /^>=(\S+)$/u.exec(clause)
    if (interval !== null && VERSION_RE.test(interval[1]) && VERSION_RE.test(interval[2])) {
      intervals.push([parseVersionCached(interval[1]), parseVersionCached(interval[2])])
    } else if (floor !== null && VERSION_RE.test(floor[1])) {
      floors.push(parseVersionCached(floor[1]))
    } else if (VERSION_RE.test(clause)) {
      exact.add(clause)
    }
  }
  compiled = { exact, intervals, floors }
  if (RANGE_CACHE.size >= 64) RANGE_CACHE.delete(RANGE_CACHE.keys().next().value)
  RANGE_CACHE.set(range, compiled)
  return compiled
}

// Published manifests use exact versions, bounded intervals, or open lower bounds (`>=x.y.z`).
export function declaresDshCompatibility(manifest, version) {
  if (typeof version !== 'string' || !VERSION_RE.test(version)) return false
  const range = dshCompatibilityRange(manifest)
  if (!range) return false
  const { exact, intervals, floors } = compileRange(range)
  if (exact.has(version)) return true
  if (intervals.length === 0 && floors.length === 0) return false
  const parsed = parseVersionCached(version)
  for (let i = 0; i < intervals.length; i += 1) {
    if (compareParsed(parsed, intervals[i][0]) >= 0 && compareParsed(parsed, intervals[i][1]) < 0) return true
  }
  for (let i = 0; i < floors.length; i += 1) {
    if (compareParsed(parsed, floors[i]) >= 0) return true
  }
  return false
}
