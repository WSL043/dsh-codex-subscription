import { randomUUID } from 'node:crypto'

const VERSION = 1
const DEFAULT_LABEL = 'Account 1'
const clone = value => value === undefined ? undefined : structuredClone(value)
const EMAIL_MAX_LENGTH = 254
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

/** Keep only a bounded, display-safe email address from a trusted OAuth result. */
export function normalizeAccountEmail(value) {
  if (typeof value !== 'string') return undefined
  const email = value.trim()
  return email.length > 0 && email.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email)
    ? email
    : undefined
}

function decodeJwtPayload(access) {
  if (typeof access !== 'string') return undefined
  const encoded = access.split('.')[1]
  if (typeof encoded !== 'string' || encoded.length === 0) return undefined
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  } catch {
    return undefined
  }
}

function emailFromAccessToken(access) {
  const payload = decodeJwtPayload(access)
  return normalizeAccountEmail(
    payload?.['https://api.openai.com/profile']?.email ?? payload?.email,
  )
}

export function isFedrampAccessToken(access) {
  return decodeJwtPayload(access)?.['https://api.openai.com/auth']?.chatgpt_account_is_fedramp === true
}

export function fedrampHeaders(access) {
  return isFedrampAccessToken(access) ? { 'x-openai-fedramp': 'true' } : {}
}

function sameOAuthAccount(previous, next) {
  if (typeof previous.accountId !== 'string' || previous.accountId.length === 0 || previous.accountId !== next.accountId) return false
  const old = decodeJwtPayload(previous.access)
  const fresh = decodeJwtPayload(next.access)
  const oldAuth = old?.['https://api.openai.com/auth']
  const freshAuth = fresh?.['https://api.openai.com/auth']
  const oldUser = oldAuth?.chatgpt_user_id ?? oldAuth?.user_id
  const freshUser = freshAuth?.chatgpt_user_id ?? freshAuth?.user_id
  if (typeof oldUser === 'string' && oldUser && typeof freshUser === 'string' && freshUser) return oldUser === freshUser
  return typeof old?.sub === 'string' && old.sub.length > 0 && old.sub === fresh?.sub
}

/** Normalize the one non-secret account attribute that may cross the UI boundary. */
export function sanitizeOAuthCredential(value) {
  const credential = assertOAuthCredential(value)
  const email = emailFromAccessToken(credential.access) ?? normalizeAccountEmail(credential.email)
  if (email === undefined) {
    delete credential.email
    return credential
  }
  return { ...credential, email }
}

function assertOAuthCredential(value) {
  if (value === null || typeof value !== 'object'
    || value.type !== 'oauth'
    || typeof value.access !== 'string' || value.access.length === 0
    || typeof value.refresh !== 'string' || value.refresh.length === 0
    || typeof value.expires !== 'number' || !Number.isFinite(value.expires)) {
    throw new Error('Codex account vault received a malformed OAuth credential')
  }
  return clone(value)
}

function parseOAuthCredential(value) {
  try {
    return assertOAuthCredential(JSON.parse(value))
  } catch (error) {
    if (error?.message === 'Codex account vault received a malformed OAuth credential') throw error
    throw new Error('Codex account vault contains malformed OAuth JSON', { cause: error })
  }
}

function normalizeLabel(value) {
  if (typeof value !== 'string') throw new Error('Codex account label must be text')
  const label = value.trim().replace(/\s+/gu, ' ')
  if (label.length === 0 || label.length > 48) throw new Error('Codex account label must contain 1 to 48 characters')
  return label
}

// Proxy routing resolves the account from request credentials without awaiting
// the vault on every request. Keep indexes updated from every validated record.
const accountCredentialIndex = new Map()
const accountChatgptIdIndex = new Map()
const accountEmailIndex = new Map()
let activeAccountIdCache
let proxyAccountVault

export function setProxyAccountVault(vault) {
  proxyAccountVault = vault
}

function rememberVaultPayload(payload) {
  if (!payload || !Array.isArray(payload.accounts)) return
  if (typeof payload.activeId === 'string' && payload.activeId !== '') activeAccountIdCache = payload.activeId
  for (const account of payload.accounts) {
    if (!account || typeof account.id !== 'string' || !account.id) continue
    const credential = account.credential
    if (!credential || typeof credential !== 'object') continue
    if (typeof credential.access === 'string' && credential.access !== '') accountCredentialIndex.set(credential.access, account.id)
    if (typeof credential.accountId === 'string' && credential.accountId !== '') accountChatgptIdIndex.set(credential.accountId, account.id)
    if (typeof credential.email === 'string' && credential.email !== '') accountEmailIndex.set(credential.email.toLowerCase(), account.id)
  }
}

export function accountKeyForAccessTokenSync(access) {
  return typeof access === 'string' && access !== '' ? accountCredentialIndex.get(access) : undefined
}

export function accountKeyForChatgptIdSync(accountId) {
  return typeof accountId === 'string' && accountId !== '' ? accountChatgptIdIndex.get(accountId) : undefined
}

export function activeAccountKeySync() {
  return activeAccountIdCache
}

/** Resolve an OAuth credential to its vault account for proxy routing. */
export function accountKeyForCredentialSync(credential) {
  if (!credential || typeof credential !== 'object') return undefined
  if (typeof credential.access === 'string') {
    const hit = accountCredentialIndex.get(credential.access)
    if (hit !== undefined) return hit
  }
  if (typeof credential.accountId === 'string') {
    const hit = accountChatgptIdIndex.get(credential.accountId)
    if (hit !== undefined) return hit
  }
  if (typeof credential.email === 'string') return accountEmailIndex.get(credential.email.toLowerCase())
  return undefined
}

/** Populate proxy indexes on first use when the vault has not been read yet. */
export async function loadProxyAccountVault() {
  if (proxyAccountVault?.list) {
    try { await proxyAccountVault.list() } catch { /* routing falls back to the active account */ }
  }
  return activeAccountIdCache
}

function assertVaultRecord(record) {
  if (record?.kind !== 'grant' || record.payload?.version !== VERSION
    || typeof record.payload.activeId !== 'string'
    || !Array.isArray(record.payload.accounts) || record.payload.accounts.length === 0) {
    throw new Error('Codex account vault contains a malformed grant record')
  }
  const ids = new Set()
  const accounts = record.payload.accounts.map(account => {
    if (account === null || typeof account !== 'object' || typeof account.id !== 'string' || account.id.length === 0
      || ids.has(account.id)) throw new Error('Codex account vault contains a malformed account id')
    ids.add(account.id)
    return {
      id: account.id,
      label: normalizeLabel(account.label),
      credential: sanitizeOAuthCredential(account.credential),
    }
  })
  if (!ids.has(record.payload.activeId)) throw new Error('Codex account vault active account is missing')
  const legacyAccountId = record.payload.legacyAccountId
  if (legacyAccountId !== undefined && !ids.has(legacyAccountId)) {
    throw new Error('Codex account vault legacy account is missing')
  }
  const normalized = {
    version: VERSION,
    activeId: record.payload.activeId,
    ...(legacyAccountId === undefined ? {} : { legacyAccountId }),
    accounts,
  }
  rememberVaultPayload(normalized)
  return normalized
}

const grant = payload => ({ kind: 'grant', payload })

export class PendingOAuthCredentialStore {
  #credential

  async read(providerId) {
    if (providerId !== 'openai-codex') throw new Error('Pending Codex login received an unknown provider')
    return clone(this.#credential)
  }

  async list() {
    return this.#credential === undefined ? [] : [{ providerId: 'openai-codex', type: 'oauth' }]
  }

  async modify(providerId, update) {
    if (providerId !== 'openai-codex') throw new Error('Pending Codex login received an unknown provider')
    const next = await update(clone(this.#credential))
    if (next !== undefined) this.#credential = sanitizeOAuthCredential(next)
    return clone(this.#credential)
  }

  async delete(providerId) {
    if (providerId !== 'openai-codex') throw new Error('Pending Codex login received an unknown provider')
    this.#credential = undefined
  }

  credential() {
    return clone(this.#credential)
  }
}

/**
 * Multi-account owner state stored in DSH's atomic plugin credential record.
 * The old single-account reference remains as a rollback source and is kept in
 * sync whenever that imported account rotates its refresh token.
 */
export class DshOAuthAccountVault {
  #tail = Promise.resolve()

  constructor(credentials, options) {
    if (credentials === undefined || credentials === null
      || typeof credentials.readRecord !== 'function'
      || typeof credentials.modifyRecord !== 'function') {
      throw new Error('Codex multi-account requires DSH credential records')
    }
    this.credentials = credentials
    this.key = options.key
    this.legacyRef = options.legacyRef
    this.legacyRefs = Object.freeze([...(options.legacyRefs ?? [])])
    this.createId = options.createId ?? randomUUID
    this.onLegacySyncFailure = options.onLegacySyncFailure ?? (() => {})
  }

  #enqueue(operation) {
    const current = this.#tail.catch(() => undefined).then(operation)
    this.#tail = current.catch(() => undefined)
    return current
  }

  async #legacyCredential() {
    for (const ref of [this.legacyRef, ...this.legacyRefs]) {
      const hit = await this.credentials.resolve(ref)
      if (hit?.value === undefined || hit.value === '') continue
      return { ref, credential: parseOAuthCredential(hit.value) }
    }
    return undefined
  }

  async #ensurePayload() {
    const existing = await this.credentials.readRecord(this.key)
    if (existing !== undefined) return assertVaultRecord(existing)
    const legacy = await this.#legacyCredential()
    if (legacy === undefined) return undefined
    const id = this.createId()
    const created = await this.credentials.modifyRecord(this.key, current => {
      if (current !== undefined) return Promise.resolve(current)
      return Promise.resolve(grant({
        version: VERSION,
        activeId: id,
        legacyAccountId: id,
        accounts: [{ id, label: DEFAULT_LABEL, credential: legacy.credential }],
      }))
    })
    return assertVaultRecord(created)
  }

  async #modifyPayload(update) {
    await this.#ensurePayload()
    let previousLegacy
    const nextRecord = await this.credentials.modifyRecord(this.key, async current => {
      if (current === undefined) throw new Error('Codex account vault is not signed in')
      const payload = assertVaultRecord(current)
      previousLegacy = payload.accounts.find(account => account.id === payload.legacyAccountId)?.credential
      const next = await update(clone(payload))
      return grant(next)
    })
    const payload = assertVaultRecord(nextRecord)
    const legacy = payload.accounts.find(account => account.id === payload.legacyAccountId)?.credential
    try {
      if (legacy === undefined) {
        if (previousLegacy !== undefined) await this.credentials.unset(this.legacyRef)
      } else if (JSON.stringify(legacy) !== JSON.stringify(previousLegacy)) {
        await this.credentials.set(this.legacyRef, JSON.stringify(legacy))
      }
    } catch {
      // The atomic grant record is authoritative. A read-only legacy source may
      // prevent rollback mirroring, but must not make a committed switch look failed.
      this.onLegacySyncFailure()
    }
    return payload
  }

  list() {
    return this.#enqueue(async () => {
      const payload = await this.#ensurePayload()
      if (payload === undefined) return []
      return payload.accounts.map(account => ({
        id: account.id,
        label: account.label,
        active: account.id === payload.activeId,
        expiresAt: account.credential.expires,
        ...(account.credential.email === undefined ? {} : { email: account.credential.email }),
      }))
    })
  }

  readActive() {
    return this.#enqueue(async () => {
      const payload = await this.#ensurePayload()
      return clone(payload?.accounts.find(account => account.id === payload.activeId)?.credential)
    })
  }

  /** One account's credential, whether or not it is the active one. */
  readAccount(id) {
    return this.#enqueue(async () => {
      const payload = await this.#ensurePayload()
      return clone(payload?.accounts.find(account => account.id === id)?.credential)
    })
  }

  /** Identify the credential actually captured by a model request, never the later active account. */
  accountForAccessToken(access) {
    if (typeof access !== 'string' || !access) return Promise.resolve(undefined)
    return this.#enqueue(async () => (await this.#ensurePayload())?.accounts.find(account => account.credential.access === access)?.id)
  }

  /** Update one account's credential (a token refresh) without changing which account is active. */
  modifyAccount(id, update) {
    return this.#enqueue(async () => {
      let result
      await this.#modifyPayload(async current => {
        const index = current.accounts.findIndex(account => account.id === id)
        if (index < 0) throw new Error('Unknown Codex account')
        const previous = clone(current.accounts[index].credential)
        const next = await update(previous)
        if (next === undefined) {
          result = previous
          return current
        }
        const credential = sanitizeOAuthCredential(next)
        if (credential.email === undefined && previous.email !== undefined) credential.email = previous.email
        const accounts = [...current.accounts]
        accounts[index] = { ...accounts[index], credential }
        result = clone(credential)
        return { ...current, accounts }
      })
      return result
    })
  }

  activeId() {
    return this.#enqueue(async () => (await this.#ensurePayload())?.activeId)
  }

  renew(id, credential, signal) {
    const next = sanitizeOAuthCredential(credential)
    return this.modifyAccount(id, current => {
      signal?.throwIfAborted()
      if (!sameOAuthAccount(current, next)) {
        const error = new Error('Codex login did not match the saved account')
        error.code = 'account-mismatch'
        throw error
      }
      return next
    })
  }

  add(label, credential) {
    return this.#enqueue(async () => {
      const normalizedLabel = normalizeLabel(label)
      const validated = sanitizeOAuthCredential(credential)
      await this.#ensurePayload()
      const id = this.createId()
      const payload = await this.#modifyPayload(current => ({
        ...current,
        activeId: id,
        accounts: [...current.accounts, { id, label: normalizedLabel, credential: validated }],
      }))
      const account = payload.accounts.find(candidate => candidate.id === id)
      return {
        id,
        label: account.label,
        active: true,
        expiresAt: account.credential.expires,
        ...(account.credential.email === undefined ? {} : { email: account.credential.email }),
      }
    })
  }

  select(id, { expectedActiveId, signal } = {}) {
    return this.#enqueue(async () => {
      let selected = false
      await this.#modifyPayload(current => {
        signal?.throwIfAborted()
        if (expectedActiveId !== undefined && current.activeId !== expectedActiveId) return current
        if (!current.accounts.some(account => account.id === id)) throw new Error('Unknown Codex account')
        selected = true
        return { ...current, activeId: id }
      })
      return selected
    })
  }

  modifyActive(update) {
    return this.#enqueue(async () => {
      const existing = await this.#ensurePayload()
      if (existing === undefined) {
        const initial = await update(undefined)
        if (initial === undefined) return undefined
        const credential = sanitizeOAuthCredential(initial)
        await this.credentials.set(this.legacyRef, JSON.stringify(credential))
        await this.#ensurePayload()
        return clone(credential)
      }
      let result
      await this.#modifyPayload(async current => {
        const index = current.accounts.findIndex(account => account.id === current.activeId)
        const previous = clone(current.accounts[index].credential)
        const next = await update(previous)
        if (next === undefined) {
          result = previous
          return current
        }
        const credential = sanitizeOAuthCredential(next)
        if (credential.email === undefined && previous.email !== undefined) credential.email = previous.email
        const accounts = [...current.accounts]
        accounts[index] = { ...accounts[index], credential }
        result = clone(credential)
        return { ...current, accounts }
      })
      return result
    })
  }

  deleteAll() {
    return this.#enqueue(async () => {
      await this.credentials.deleteRecord(this.key)
      await this.credentials.unset(this.legacyRef)
      for (const ref of this.legacyRefs) await this.credentials.unset(ref)
    })
  }

  remove(id) {
    return this.#enqueue(async () => {
      await this.#modifyPayload(current => {
        if (!current.accounts.some(account => account.id === id)) throw new Error('Unknown Codex account')
        if (current.accounts.length === 1) throw new Error('Cannot remove the last account; sign out instead')
        const accounts = current.accounts.filter(account => account.id !== id)
        const { legacyAccountId, ...rest } = current
        return {
          ...rest,
          activeId: current.activeId === id ? accounts[0].id : current.activeId,
          ...(legacyAccountId === undefined || legacyAccountId === id ? {} : { legacyAccountId }),
          accounts,
        }
      })
    })
  }
}
