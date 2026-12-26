import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAccountAliases, menuAccounts, normalizeAlias } from '../src/account-aliases.js'
import { accountNames } from '../src/account-names.js'

const t = () => 'Account {number}'
const rows = ['alpha', 'amber'].map((name, i) => ({ id: `local-${i}`, label: `Account ${i + 1}`, email: `${name}@example.com`, active: i === 0 }))

test('identities with the same initial stay distinct, including duplicate labels and missing email', () => {
  assert.deepEqual(accountNames(menuAccounts(rows), t), ['alpha@example.com', 'amber@example.com'])
  assert.deepEqual(accountNames([{ label: 'Account 1' }, {}], t), ['Account 1', 'Account 2'])
  assert.deepEqual(accountNames([{ alias: 'Team' }, { alias: 'Team' }], t), ['Team · #1', 'Team · #2'])
  assert.deepEqual(accountNames([{ alias: 'Account 2' }, {}], t), ['Account 2 · #1', 'Account 2 · #2'])
})

test('profile-local edits survive reorder, reject stale writes, and never change the vault', async tctx => {
  const dir = await mkdtemp(join(tmpdir(), 'alias-'))
  tctx.after(() => rm(dir, { force: true, recursive: true }))
  const initial = structuredClone(rows)
  let writable = true
  const open = () => createAccountAliases(dir, { list: async () => rows }, () => writable)
  const store = open()
  const edits = rows.map(({ id }, i) => ({ id, alias: `  Team ${i}  `, expected: '' }))
  await Promise.all(edits.map(input => store.update(input)))
  assert.deepEqual(accountNames(menuAccounts([...rows].reverse(), open()), t), ['Team 1 · amber@example.com', 'Team 0 · alpha@example.com'])
  await assert.rejects(store.update(edits[0]), /changed/)
  await assert.rejects(store.update({ ...edits[0], id: 'missing' }), /unavailable/)
  writable = false
  await assert.rejects(store.update(edits[1]), /unavailable/)
  writable = true
  await store.update({ ...edits[0], alias: '  ', expected: 'Team 0' })
  assert.equal(store.decorate(rows[0]).alias, undefined)
  store.remove(rows[1].id)
  assert.equal(open().decorate(rows[1]).alias, undefined)
  await store.update(edits[0]); store.clear()
  assert.equal(open().decorate(rows[0]).alias, undefined)
  assert.deepEqual(rows, initial)
})

test('alias validation counts visible characters and rejects hidden control sequences', () => {
  assert.equal(normalizeAlias('  Research  '), 'Research')
  assert.equal(normalizeAlias('🌙'.repeat(32)).length, 64)
  for (const bad of [null, 'X'.repeat(33), 'a\nb', '\u200b', 'a\u202eb', '\u2066']) assert.throws(() => normalizeAlias(bad))
})
