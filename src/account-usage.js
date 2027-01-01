// Quota of every signed-in account, read without switching the active one. Each account
// gets its own pi-ai OAuth store over the vault, so an expired token is refreshed and
// written back to that account's own record, never to the active one.
import { createCodexUsageReader } from './usage.js'
import { isAccessFailureMessage, SIGN_IN_RENEW } from './http-failure.js'

const PROVIDER = 'openai-codex'
const MAX_PARALLEL = 4

const assertProvider = providerId => {
  if (providerId !== PROVIDER) throw new Error('Codex account usage received an unknown provider')
}

/** pi-ai's OAuth credential store, bound to one account of the vault. */
export function accountCredentialStore(vault, id, expirySkewMs = 0, withAccount = (_accountId, fn) => fn()) {
  const shift = credential => credential === undefined || expirySkewMs === 0 ? credential : { ...credential, expires: credential.expires - expirySkewMs }
  return {
    async read(providerId, options) {
      assertProvider(providerId)
      options?.signal?.throwIfAborted()
      return shift(await vault.readAccount(id))
    },
    async list(options) {
      options?.signal?.throwIfAborted()
      return (await vault.readAccount(id)) === undefined ? [] : [{ providerId: PROVIDER, type: 'oauth' }]
    },
    async modify(providerId, update, options) {
      assertProvider(providerId)
      options?.signal?.throwIfAborted()
      return vault.modifyAccount(id, async current => {
        options?.signal?.throwIfAborted()
        return withAccount(id, () => update(shift(current)))
      })
    },
    async delete() {
      throw new Error('An account usage read cannot remove a sign-in')
    },
  }
}

/**
 * @param {object} options
 * @param {{ list(): Promise<object[]>, readAccount(id: string): Promise<object|undefined>, modifyAccount: Function }} options.vault
 * @param {(credentials: object) => object} options.createModels builds a pi-ai Models over a credential store, with the Codex provider set
 * @param {typeof fetch} options.fetch
 */
export function createAccountUsageReader({ vault, createModels, fetch, expirySkewMs = 0, now = Date.now, activeReader, runForAccount = (_id, fn) => fn(), onObserved }) {
  const readers = new Map()
  const readerFor = id => {
    let reader = readers.get(id)
    if (reader === undefined) {
      const models = createModels(accountCredentialStore(vault, id, expirySkewMs, runForAccount))
      reader = createCodexUsageReader({
        getAuth: options => models.getAuth(PROVIDER, options),
        readCredential: options => {
          options?.signal?.throwIfAborted()
          return vault.readAccount(id)
        },
        fetch,
        now,
        onObserved: onObserved ? entry => onObserved({ ...entry, accountId: id }) : undefined,
      })
      readers.set(id, reader)
    }
    return reader
  }
  const summarize = (error, signal) => {
    if (signal?.aborted) throw error
    if (error?.code === 'ERR_PROXY_UNAVAILABLE') return 'Account proxy is unreachable'
    const message = error instanceof Error ? error.message : ''
    return isAccessFailureMessage(message) || ['ChatGPT subscription is not signed in', 'ChatGPT sign-in needs to be renewed'].includes(message) || message.includes('blocked this request')
      ? message
      : 'Could not read ChatGPT usage'
  }

  return Object.freeze({
    readAccount: (id, options) => runForAccount(id, () => readerFor(id).read(options)),
    /** One entry per account: its usage reading, or the reason it could not be read. */
    async readAll({ force = false, signal, partialOnTimeout = false } = {}) {
      const accounts = await vault.list()
      for (const id of [...readers.keys()]) if (!accounts.some(account => account.id === id)) readers.delete(id)
      const entries = new Array(accounts.length)
      let next = 0
      const worker = async () => {
        while (next < accounts.length) {
          const index = next++
          const account = accounts[index]
          if (partialOnTimeout && signal?.aborted && signal.reason?.name === 'TimeoutError') return
          signal?.throwIfAborted()
          if (account.needsRenewal) {
            readers.delete(account.id)
            entries[index] = { id: account.id, error: SIGN_IN_RENEW }
            continue
          }
          try {
            const useActive = account.active && activeReader !== undefined && (await vault.activeId?.()) === account.id
            const reader = useActive ? activeReader : readerFor(account.id)
            entries[index] = { id: account.id, usage: await runForAccount(account.id, () => reader.read({ force, signal })) }
          } catch (error) {
            if (partialOnTimeout && signal?.aborted && signal.reason?.name === 'TimeoutError') return
            const summary = summarize(error, signal)
            try { onObserved?.({ accountId: account.id, error: summary, observedAt: now() }) } catch {}
            entries[index] = { id: account.id, error: summary }
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL, accounts.length) }, worker))
      return partialOnTimeout ? entries.filter(Boolean) : entries
    },
    clear() { readers.clear() },
  })
}
