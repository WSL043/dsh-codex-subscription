// Phone remote-control persisted defaults, realtime voice lists, and sandbox/project helpers.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { seconds } from './remote-control-tools.js'

// The voices Codex itself offers per realtime version (codex-rs/protocol RealtimeVoicesList::builtin). The phone shows the
// list for the version it starts (v3 for the live voice), so every list has to be present.
const V1_VOICES = ['juniper', 'maple', 'spruce', 'ember', 'vale', 'breeze', 'arbor', 'sol', 'cove']
export const REALTIME_VOICES = {
  v1: V1_VOICES,
  v2: ['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar'],
  v3: [...V1_VOICES, 'marin', 'aube', 'bubbie', 'haetsal', 'hanul', 'himari', 'leher', 'miko', 'neer', 'porto', 'rindo', 'rio', 'rivage', 'selva', 'sonna', 'tinta', 'viola'],
  defaultV1: 'cove', defaultV2: 'marin',
}

/** The phone's saved defaults, nested like a config file and kept across restarts. */
export function createPhoneConfig(file) {
  let value = {}
  try { if (file) value = JSON.parse(readFileSync(file, 'utf8')) } catch { /* a first run has none */ }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) value = {}
  // Long-running work requires an explicit per-thread selection, not a saved phone default.
  const dropPersistent = () => {
    if (typeof value.model_reasoning_effort === 'string' && value.model_reasoning_effort.trim() === 'persistent') delete value.model_reasoning_effort
  }
  dropPersistent()
  const save = () => { if (!file) return; try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value)) } catch { /* the defaults then last for this run */ } }
  const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype', ...Object.getOwnPropertyNames(Object.prototype)])
  return {
    read: () => structuredClone(value),
    write(edits) {
      if (!Array.isArray(edits)) return
      for (const edit of edits.slice(0, 50)) {
        const path = typeof edit?.keyPath === 'string' ? edit.keyPath.split('.').filter(Boolean) : []
        if (path.length === 0 || path.length > 6 || path.some(part => FORBIDDEN.has(part))) continue
        let node = value
        for (const part of path.slice(0, -1)) {
          if (!Object.hasOwn(node, part) || node[part] === null || typeof node[part] !== 'object') node[part] = {}
          node = node[part]
        }
        if (edit.value === null || edit.value === undefined) delete node[path.at(-1)]
        else node[path.at(-1)] = edit.value
      }
      dropPersistent()
      save()
    },
  }
}

export const sandboxFor = (preset, cwd) => preset === 'danger-full-access' || preset === 'auto'
  ? { type: 'dangerFullAccess' }
  : { type: 'workspaceWrite', writableRoots: cwd ? [cwd] : [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false }

export function permissionPresetFromParams(params) {
  const type = params?.sandboxPolicy?.type ?? (typeof params?.sandbox === 'string' ? params.sandbox : undefined)
  if (type === 'dangerFullAccess' || type === 'danger-full-access') return 'danger-full-access'
  if (type === 'workspaceWrite' || type === 'workspace-write') return 'workspace-write'
  return undefined
}

export const projectOf = (entry, position, directory = entry.path) => {
  const rootPath = typeof directory === 'string' && directory !== '' ? directory : undefined
  return {
    id: String(entry.id), name: entry.title || (rootPath ? rootPath.split(/[\\/]/u).filter(Boolean).at(-1) : '') || 'Workspace',
    roots: rootPath ? [{ path: rootPath }] : [], metadata: {}, position, createdAt: seconds(entry.createdAt), updatedAt: seconds(entry.updatedAt),
    recencyAt: entry.sessionIds?.length ? seconds(entry.updatedAt) : null,
  }
}
