import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { stage } from './session-preferences.js'

export function normalizeAlias(value) {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)) throw new Error('Invalid alias')
  const clean = value.trim().normalize('NFC')
  if (clean.length > 256 || (clean && !/[^\s\p{Cf}\p{M}]/u.test(clean)) ||
      Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(clean)).length > 32) throw new Error('Invalid alias')
  return clean
}

// One private file per local vault ID. Neither OAuth nor the account label is edited.
export function createAccountAliases(directory, vault, writable) {
  const file = id => join(directory, createHash('sha256').update(id).digest('hex') + '.json')
  function get(id) {
    if (!directory) return ''
    let raw
    try { raw = readFileSync(file(id), 'utf8') }
    catch (error) { if (error.code === 'ENOENT') return ''; throw error }
    const row = JSON.parse(raw)
    if (row?.version !== 1) throw new Error('Unsupported account alias format')
    return normalizeAlias(row.alias)
  }
  function decorate(account) {
    try {
      const alias = get(account.id)
      return alias ? { ...account, alias } : account
    } catch { return { ...account, aliasUnavailable: true } }
  }
  function remove(id) {
    if (directory && typeof id === 'string' && id) rmSync(file(id), { force: true })
  }
  function clear() {
    if (!directory) return
    let entries
    try { entries = readdirSync(directory) } catch (error) { if (error.code === 'ENOENT') return; throw error }
    for (const entry of entries) if (/^[a-f0-9]{64}\.json$/u.test(entry)) rmSync(join(directory, entry), { force: true })
  }
  async function update({ id, alias, expected }, signal) {
    const next = normalizeAlias(alias)
    if (!directory || !writable() || typeof id !== 'string' || !id || !(await vault.list()).some(row => row.id === id)) throw new Error('Account unavailable')
    signal?.throwIfAborted()
    // No await between checking the edit base and publishing this account's file.
    if (get(id) !== expected) throw new Error('Alias changed')
    if (next) {
      const path = file(id)
      const temp = stage(path, { alias: next })
      try { renameSync(temp, path) } finally { rmSync(temp, { force: true }) }
    } else remove(id)
    return { id, alias: next }
  }
  return { update, decorate, clear, remove }
}

export function menuAccounts(rows, aliases) {
  return rows.map((row, index) => {
    const { id, active, alias, label, email } = aliases?.decorate(row) ?? row
    return { id, active, number: index + 1, alias: alias || '', label, ...(email ? { email } : {}) }
  })
}
