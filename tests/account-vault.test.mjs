import assert from 'node:assert/strict'
import test from 'node:test'

import { DshOAuthAccountVault } from '../src/account-vault.js'
import { createAccountFailover } from '../src/account-failover.js'
import { createCodexAuthService, DshOAuthCredentialStore } from '../src/credential-store.js'
import { CodexLoginCoordinator, createCodexRpcHandler } from '../src/login-coordinator.js'
import { createCodexNetworkTransport } from '../src/oauth-network.js'
import { SIGN_IN_RENEW, authFailureMessage, setAuthFailureLogger } from '../src/http-failure.js'

const oauth = suffix => ({
  type: 'oauth',
  access: `access-${suffix}`,
  refresh: `refresh-${suffix}`,
  expires: 1_900_000_000_000,
  accountId: `account-${suffix}`,
})

function memoryCredentials({ refs = {}, records = {} } = {}) {
  const refValues = new Map(Object.entries(refs))
  const recordValues = new Map(Object.entries(records))
  return {
    async resolve(ref) { return refValues.has(ref) ? { value: refValues.get(ref), source: 'file' } : undefined },
    async set(ref, value) { refValues.set(ref, value) },
    async unset(ref) { refValues.delete(ref) },
    async readRecord(key) { return structuredClone(recordValues.get(key)) },
    async modifyRecord(key, mutate) {
      const next = await mutate(structuredClone(recordValues.get(key)))
      if (next !== undefined) recordValues.set(key, structuredClone(next))
      return structuredClone(recordValues.get(key))
    },
    async deleteRecord(key) { recordValues.delete(key) },
    readRef(ref) { return refValues.get(ref) },
    readRecordRaw(key) { return structuredClone(recordValues.get(key)) },
  }
}

test('revocation follows the rejected token, never the active account or a replacement credential (#315)', async t => {
  const ids = ['local-1', 'local-2']
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('one')) } })
  const vault = new DshOAuthAccountVault(backend, {key:'accounts', legacyRef:'CODEX_OAUTH', createId:()=>ids.shift()})
  await vault.list()
  await vault.add('Two',oauth('two'))
  const log = []
  setAuthFailureLogger((...args)=>log.push(args))
  t.after(()=>setAuthFailureLogger(undefined))
  let code = 'unauthorized'
  let requests = 0
  const network = createCodexNetworkTransport({
    resolveAccountProxy:()=>({isolated:true,candidates:['http://mock.invalid']}),
    fetchThroughProxy:async()=>{ requests++; return Response.json({error:{code,message:'private-data'}},{status:401}) },
    isTokenRevoked:token=>vault.isRevoked(token),
    onTokenRevoked:token=>vault.noteRevoked(token),
  })
  t.after(()=>network.dispose())
  const reject = async () => {
    const response = await network.fetch('catalog','https://chatgpt.com/backend-api/codex/models',
      {headers:{authorization:'Bearer access-one'}})
    assert.equal(await authFailureMessage(response),SIGN_IN_RENEW)
    assert.equal((await response.json()).error.code,code)
  }
  await reject()
  assert.ok((await vault.list()).every(a=>!a.needsRenewal))
  code = 'token_revoked'
  await reject()
  assert.deepEqual((await vault.list()).filter(a=>a.needsRenewal).map(a=>a.id),['local-1'])
  assert.equal(await vault.select('local-1',{expectedActiveId:'local-2'}),false)
  assert.equal(await vault.activeId(),'local-2')
  assert.doesNotMatch(JSON.stringify(log),/private-data|access-one/)
  await vault.modifyAccount('local-1', current=>({...current,access:'replacement'}))
  for (const area of ['catalog', 'quota']) {
    await assert.rejects(network.fetch(area,'https://chatgpt.com/backend-api/codex/models',
      {headers:{authorization:'Bearer access-one'}}), {code:'token-revoked', message:SIGN_IN_RENEW})
  }
  assert.equal(requests, 2, 'manual refresh and late requests never send a known revoked token')
  code = 'unauthorized'
  await network.fetch('catalog','https://chatgpt.com/backend-api/codex/models',
    {headers:{authorization:'Bearer replacement'}})
  assert.equal(requests, 3, 'a replacement credential for the same account can refresh')
  assert.ok((await vault.list()).every(a=>!a.needsRenewal))
})

test('nine-account recovery skips seven revoked credentials and accepts a renewed one (#315)', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth(0)) } })
  let serial = 0
  const vault = new DshOAuthAccountVault(backend, {
    key: 'accounts', legacyRef: 'CODEX_OAUTH', createId: () => 'id-' + ++serial,
  })
  const accounts = await vault.list()
  for (let i = 1; i < 9; i++) accounts.push(await vault.add('Account ' + i, oauth(i)))
  for (let i = 1; i < 8; i++) vault.noteRevoked('access-' + i)
  await vault.select(accounts[0].id)
  const switches = []
  const failover = createAccountFailover({
    listAccounts: async () => (await vault.list()).filter(account => !account.needsRenewal),
    activeAccountId: () => vault.activeId(),
    switchAccount: async (id, options) => {
      switches.push(id)
      return vault.select(id, options)
    },
  })
  const request = { agent: { session: { id: 'nine', append() {} } }, provider: 'openai-codex',
    turn: 1, step: 1, failure: { code: 'QUOTA' } }
  assert.deepEqual(await failover(request, assert.fail), { kind: 'retry' })
  assert.deepEqual(switches, [accounts[8].id])
  await vault.modifyAccount(accounts[1].id, old => ({ ...old, access: 'renewed' }))
  vault.noteRevoked('access-1')
  assert.deepEqual(await failover({ ...request, turn: 2 }, assert.fail), { kind: 'retry' })
  assert.deepEqual(switches, [accounts[8].id, accounts[1].id])
})

test('manual switch forwards cancellation and returns only a safe lock error (#316)',async()=>{
  const {signal} = new AbortController()
  const rpc = createCodexRpcHandler({selectAccount:async (id,options)=>{
    assert.equal(options.signal,signal)
    throw Object.assign(new Error('private lock path'),{code:'FILE_LOCK_TIMEOUT'})
  }})
  const result = await rpc('account/select',{id:'local-1'},signal)
  assert.equal(result.error.code,'credential-lock-timeout')
  assert.doesNotMatch(JSON.stringify(result),/private lock path/)
})

test('conditional failover cannot overwrite a queued manual switch or an aborted turn (#279)', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('one')) } })
  const ids = ['local-1', 'local-2', 'local-3']
  const vault = new DshOAuthAccountVault(backend, { key: 'accounts', legacyRef: 'CODEX_OAUTH', createId: () => ids.shift() })
  await vault.list(); await vault.add('Two', oauth('two')); await vault.add('Three', oauth('three')); await vault.select('local-1')
  const manual = vault.select('local-2')
  const automatic = vault.select('local-3', { expectedActiveId: 'local-1' })
  await manual
  assert.equal(await automatic, false)
  assert.equal(await vault.activeId(), 'local-2')
  await assert.rejects(vault.select('local-3', { expectedActiveId: 'local-2', signal: AbortSignal.abort() }))
  assert.equal(await vault.activeId(), 'local-2')
  assert.equal(await vault.accountForAccessToken('access-one'), 'local-1', 'identifies the sent credential, independently of active account')
  assert.equal(await vault.accountForAccessToken('unknown-token'), undefined)
})

test('corrupt saved credentials can be cleared without reading or parsing them', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: '{broken' }, records: { 'dsh-codex-subscription/accounts': { invalid: true } } })
  const vault = new DshOAuthAccountVault(backend, { key: 'dsh-codex-subscription/accounts', legacyRef: 'CODEX_OAUTH' })
  await assert.rejects(vault.readActive())
  await vault.deleteAll()
  assert.equal(await vault.readActive(), undefined)
  assert.deepEqual(await vault.list(), [])
})

test('account vault imports the existing login without deleting or exposing it', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('legacy')) } })
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts',
    legacyRef: 'CODEX_OAUTH',
    createId: () => 'local-1',
  })

  assert.deepEqual(await vault.list(), [{
    id: 'local-1', label: 'Account 1', active: true, expiresAt: oauth('legacy').expires,
  }])
  assert.deepEqual(await vault.readActive(), oauth('legacy'))
  assert.deepEqual(JSON.parse(backend.readRef('CODEX_OAUTH')), oauth('legacy'))
  assert.doesNotMatch(JSON.stringify(await vault.list()), /access-|refresh-|account-legacy/u)
})

test('account vault adds, switches, refreshes, and removes accounts independently', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('one')) } })
  const ids = ['local-1', 'local-2']
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts',
    legacyRef: 'CODEX_OAUTH',
    createId: () => ids.shift(),
  })

  await vault.list()
  const added = await vault.add('Work', oauth('two'))
  assert.equal(added.id, 'local-2')
  assert.deepEqual(await vault.readActive(), oauth('two'))
  await vault.modifyActive(current => ({ ...current, access: 'access-two-new' }))
  await vault.select('local-1')
  assert.deepEqual(await vault.readActive(), oauth('one'))
  await vault.remove('local-2')
  assert.deepEqual(await vault.list(), [{
    id: 'local-1', label: 'Account 1', active: true, expiresAt: oauth('one').expires,
  }])

  const raw = backend.readRecordRaw('dsh-codex-subscription/accounts')
  assert.equal(raw.kind, 'grant')
  assert.equal(raw.payload.accounts.find(account => account.id === 'local-2'), undefined)
})

test('account vault clears the legacy pointer when its account is removed', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('one')) } })
  const ids = ['local-1', 'local-2']
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts',
    legacyRef: 'CODEX_OAUTH',
    createId: () => ids.shift(),
  })

  await vault.list()
  await vault.add('Work', oauth('two'))
  await vault.select('local-1')
  await vault.remove('local-1')

  const raw = backend.readRecordRaw('dsh-codex-subscription/accounts')
  assert.equal('legacyAccountId' in raw.payload, false)
  assert.equal(raw.payload.activeId, 'local-2')
  assert.deepEqual(raw.payload.accounts.map(account => account.id), ['local-2'])
  assert.deepEqual(await vault.readActive(), oauth('two'))
  assert.equal(backend.readRef('CODEX_OAUTH'), undefined)
})

test('account vault serializes refreshes against the selected account snapshot', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('zero')) } })
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts',
    legacyRef: 'CODEX_OAUTH',
    createId: () => 'local-1',
  })
  await vault.list()
  let release
  const gate = new Promise(resolve => { release = resolve })
  const seen = []
  const first = vault.modifyActive(async current => {
    seen.push(current.refresh)
    await gate
    return oauth('one')
  })
  const second = vault.modifyActive(async current => {
    seen.push(current.refresh)
    return oauth('two')
  })
  release()
  await Promise.all([first, second])
  assert.deepEqual(seen, ['refresh-zero', 'refresh-one'])
  assert.deepEqual(await vault.readActive(), oauth('two'))
})

test('account vault rejects unsafe labels and cannot remove the last account', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('one')) } })
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts',
    legacyRef: 'CODEX_OAUTH',
    createId: () => 'local-1',
  })
  await vault.list()
  await assert.rejects(() => vault.add(' '.repeat(4), oauth('two')), /label/i)
  await assert.rejects(() => vault.remove('local-1'), /last account/i)
})

test('account status exposes a sanitized email for each account without provider identifiers', async () => {
  const first = { ...oauth('one'), email: 'alice@example.com' }
  const second = { ...oauth('two'), email: 'bob@example.net' }
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(first) } })
  const ids = ['local-1', 'local-2']
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts', legacyRef: 'CODEX_OAUTH', createId: () => ids.shift(),
  })
  const store = new DshOAuthCredentialStore(backend, 'CODEX_OAUTH', [], { vault })
  const service = createCodexAuthService({ async login() {}, async logout() {} }, store, { accountVault: vault })

  await vault.list()
  await vault.add('Work', second)
  const status = await service.status()

  assert.deepEqual(status.accounts.map(({ email, label, active }) => ({ email, label, active })), [
    { email: 'alice@example.com', label: 'Account 1', active: false },
    { email: 'bob@example.net', label: 'Work', active: true },
  ])
  assert.doesNotMatch(JSON.stringify(status), /access-|refresh-|account-one|account-two/u)
})

test('account vault extracts the real namespaced profile email from the access JWT and tolerates malformed claims', async () => {
  const jwt = payload => `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`
  const backend = memoryCredentials({ refs: {
    CODEX_OAUTH: JSON.stringify({ ...oauth('jwt'), access: jwt({
      'https://api.openai.com/profile': { email: 'jwt@example.com', email_verified: true },
    }) }),
  } })
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts', legacyRef: 'CODEX_OAUTH', createId: () => 'local-jwt',
  })

  assert.equal((await vault.list())[0].email, 'jwt@example.com')
  await vault.modifyActive(current => ({ ...current, access: jwt({
    'https://api.openai.com/profile': { email: 'new@example.com', email_verified: true },
  }) }))
  assert.equal((await vault.list())[0].email, 'new@example.com')

  const malformed = new DshOAuthAccountVault(memoryCredentials({ refs: {
    CODEX_OAUTH: JSON.stringify({ ...oauth('bad'), access: jwt({
      'https://api.openai.com/profile': { email: 'not-an-email' },
    }) }),
  } }), {
    key: 'dsh-codex-subscription/accounts', legacyRef: 'CODEX_OAUTH', createId: () => 'local-bad',
  })
  assert.equal((await malformed.list())[0].email, undefined)
})

test('pi credential adapter can create and delete the first vault account', async () => {
  const backend = memoryCredentials()
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts',
    legacyRef: 'CODEX_OAUTH',
    createId: () => 'local-1',
  })
  const store = new DshOAuthCredentialStore(backend, 'CODEX_OAUTH', [], { vault })
  await store.modify('openai-codex', () => oauth('initial'))
  assert.deepEqual(await store.read('openai-codex'), oauth('initial'))
  assert.equal((await vault.list())[0].id, 'local-1')
  await store.delete('openai-codex')
  assert.deepEqual(await vault.list(), [])
  assert.equal(backend.readRef('CODEX_OAUTH'), undefined)
})

test('auth service adds a second account through isolated temporary credentials', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('one')) } })
  const ids = ['local-1', 'local-2']
  const vault = new DshOAuthAccountVault(backend, {
    key: 'dsh-codex-subscription/accounts', legacyRef: 'CODEX_OAUTH', createId: () => ids.shift(),
  })
  const store = new DshOAuthCredentialStore(backend, 'CODEX_OAUTH', [], { vault })
  const service = createCodexAuthService({ async login() {}, async logout() {} }, store, {
    accountVault: vault,
    createLoginModels: pending => ({
      async login() { await pending.modify('openai-codex', () => oauth('two')) },
    }),
  })
  await service.login({}, { label: 'Work' })
  const status = await service.status()
  assert.equal(status.accounts.length, 2)
  assert.deepEqual(status.accounts.map(({ id, label, active }) => ({ id, label, active })), [
    { id: 'local-1', label: 'Account 1', active: false },
    { id: 'local-2', label: 'Work', active: true },
  ])
  assert.doesNotMatch(JSON.stringify(status), /access-|refresh-|account-two/u)
})

test('a read-only legacy source cannot turn a committed account switch into a false failure', async () => {
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(oauth('one')) } })
  const originalSet = backend.set
  let syncFailures = 0
  const ids = ['local-1', 'local-2']
  const vault = new DshOAuthAccountVault({
    ...backend,
    async set(ref, value) {
      if (ref === 'CODEX_OAUTH') throw new Error('read-only source shadows this ref')
      return originalSet(ref, value)
    },
  }, {
    key: 'dsh-codex-subscription/accounts', legacyRef: 'CODEX_OAUTH',
    createId: () => ids.shift(), onLegacySyncFailure: () => { syncFailures += 1 },
  })
  await vault.list()
  await vault.add('Work', oauth('two'))
  await vault.select('local-1')
  assert.equal((await vault.list()).find(account => account.active).id, 'local-1')
  assert.equal(syncFailures, 0)
})

test('renewal updates the selected saved identity and a different user in the same workspace cannot replace it', async () => {
  const credential = (token, user) => ({
    ...oauth(token), accountId: 'shared-workspace',
    access: 'e30.' + Buffer.from(JSON.stringify({
      'https://api.openai.com/auth': { chatgpt_user_id: user }, jti: token,
    })).toString('base64url') + '.fixture',
  })
  const backend = memoryCredentials({ refs: { CODEX_OAUTH: JSON.stringify(credential('old', 'original-user')) } })
  const ids = ['original', 'active']
  const vault = new DshOAuthAccountVault(backend, { key: 'accounts', legacyRef: 'CODEX_OAUTH', createId: () => ids.shift() })
  await vault.add('Other', oauth('other'))
  let returned = credential('new', 'different-user')
  const store = new DshOAuthCredentialStore(backend, 'CODEX_OAUTH', [], { vault })
  const auth = createCodexAuthService({}, store, {
    accountVault: vault,
    createLoginModels: pending => ({ login: () => pending.modify('openai-codex', () => returned) }),
  })
  const coordinator = new CodexLoginCoordinator(auth)
  const refused = await coordinator.start({ method: 'browser', renewId: 'original' })
  assert.equal(refused.phase, 'failed')
  assert.equal(refused.failure, 'account-mismatch')
  assert.deepEqual(await vault.readAccount('original'), credential('old', 'original-user'))
  returned = credential('new', 'original-user')
  const renewed = await coordinator.start({ method: 'browser', renewId: 'original' })
  assert.equal(renewed.phase, 'authenticated')
  assert.deepEqual(await vault.readAccount('original'), returned)
  assert.deepEqual((await vault.list()).map(({ id, label, active }) => ({ id, label, active })), [
    { id: 'original', label: 'Account 1', active: false }, { id: 'active', label: 'Other', active: true },
  ])
  assert.deepEqual(await vault.readActive(), oauth('other'))
})

test('activeId does not deadlock when called re-entrantly inside modifyActive or modifyAccount (#306)', { timeout: 5_000 }, async () => {
  const backend = memoryCredentials()
  const ids = ['local-1', 'local-2']
  const vault = new DshOAuthAccountVault(backend, { key: 'accounts', legacyRef: 'CODEX_OAUTH', createId: () => ids.shift() })

  // Empty vault first-login modifyActive must not deadlock on activeId().
  let seenInEmpty = 'unset'
  await vault.modifyActive(async (current, accountId) => {
    assert.equal(current, undefined)
    assert.equal(accountId, null)
    seenInEmpty = await vault.activeId()
    return oauth('one')
  })
  assert.equal(seenInEmpty, undefined)

  await vault.add('Work', oauth('two'))
  assert.equal(await vault.activeId(), 'local-2')

  // Existing vault modifyActive passes and exposes the active account id re-entrantly.
  let seenInActive
  await vault.modifyActive(async (current, accountId) => {
    assert.equal(accountId, 'local-2')
    seenInActive = await vault.activeId()
    return { ...current, access: 'access-two-refreshed' }
  })
  assert.equal(seenInActive, 'local-2')

  // modifyAccount on a non-active account exposes that account's id re-entrantly without deadlock.
  let seenInSecondary
  await vault.modifyAccount('local-1', async (current, accountId) => {
    assert.equal(accountId, 'local-1')
    seenInSecondary = await vault.activeId()
    return { ...current, access: 'access-one-refreshed' }
  })
  assert.equal(seenInSecondary, 'local-1')
  assert.equal(await vault.activeId(), 'local-2')

  // Other queued vault operations fail fast instead of deadlocking when called re-entrantly.
  await assert.rejects(
    vault.modifyActive(async () => vault.readActive()),
    /cannot be re-entered/u,
  )

  // Async descendants spawned inside a modification must NOT read stale activeId after completion.
  let deferredCheck
  await vault.modifyAccount('local-1', async current => {
    deferredCheck = () => vault.activeId()
    return current
  })
  await vault.select('local-2')
  assert.equal(await deferredCheck(), 'local-2')
})
