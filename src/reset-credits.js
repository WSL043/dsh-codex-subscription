import { fedrampHeaders } from './account-vault.js'
import { readSubscriptionCredentials } from './subscription-credentials.js'
import { randomUUID as nodeRandomUUID } from 'node:crypto'

import { USER_AGENT } from './version.js'
import { authFailureMessage } from './http-failure.js'

export const CODEX_RESET_CREDITS_URL = 'https://chatgpt.com/backend-api/wham/rate-limit-reset-credits'
export const CODEX_RESET_CONSUME_URL = `${CODEX_RESET_CREDITS_URL}/consume`

const DEFAULT_CONFIRM_DELAY_MS = 5_000
const DEFAULT_CHALLENGE_TTL_MS = 60_000
const DEFAULT_TIMEOUT_MS = 15_000
const MAX_COPY_LENGTH = 240
const UNCERTAIN_RESET_RESULT = 'Quota reset result is uncertain; retry this confirmation to check the same request'

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)

const requestSignal = (signal, timeoutMs) => {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout])
}

function safeCopy(value) {
  return typeof value === 'string' && value.length > 0
    ? value.slice(0, MAX_COPY_LENGTH)
    : undefined
}

function credentialsOf({ access, accountId }) {
  if (typeof access !== 'string' || access.length === 0
    || typeof accountId !== 'string' || accountId.length === 0) {
    throw new Error('ChatGPT subscription is not signed in')
  }
  return { access, accountId }
}

function expirationOf(value) {
  if (value === undefined || value === null) return undefined
  if (Number.isSafeInteger(value) && value > 0) return value * 1_000
  if (typeof value === 'string' && value.length > 0 && value.length <= 64) {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  throw new Error('ChatGPT returned malformed quota reset details')
}

function parseDetails(value, now) {
  if (!record(value) || !Number.isSafeInteger(value.available_count) || value.available_count < 0
    || !Array.isArray(value.credits)) {
    throw new Error('ChatGPT returned malformed quota reset details')
  }
  if (value.available_count === 0) throw new Error('No quota reset is available')
  const available = value.credits
    .filter(credit => record(credit)
      && typeof credit.id === 'string' && credit.id.length > 0 && credit.id.length <= 256
      && typeof credit.status === 'string' && credit.status.toLowerCase() === 'available'
      && (!credit.reset_type || ['rate_limit', 'codex_rate_limits'].includes(credit.reset_type)))
    .map(credit => {
      const expiresAt = expirationOf(credit.expires_at)
      return { credit, expiresAt }
    })
    .filter(({ expiresAt }) => expiresAt === undefined || expiresAt > now)
    .sort((a, b) => (a.expiresAt ?? Number.MAX_SAFE_INTEGER) - (b.expiresAt ?? Number.MAX_SAFE_INTEGER))
  if (available.length === 0) throw new Error('No usable quota reset is available')
  return {
    availableCount: value.available_count,
    credits: available.map(({ credit, expiresAt }) => ({
      creditId: credit.id,
      title: safeCopy(credit.title),
      description: safeCopy(credit.description),
      creditExpiresAt: expiresAt,
    })),
  }
}

function parseConsumeResult(value) {
  if (!record(value) || !['reset', 'nothing_to_reset', 'no_credit', 'already_redeemed'].includes(value.code)) {
    throw new Error('ChatGPT returned an unreadable quota reset response')
  }
  const windowsReset = Array.isArray(value.windows_reset)
    ? value.windows_reset.filter(item => typeof item === 'string').slice(0, 16)
    : []
  const windowsResetCount = Number.isSafeInteger(value.windows_reset)
    && value.windows_reset >= 0 && value.windows_reset <= 16
    ? value.windows_reset
    : undefined
  return { code: value.code, windowsReset, ...(windowsResetCount === undefined ? {} : { windowsResetCount }) }
}

/**
 * Host-only reset redemption. The browser receives an opaque, short-lived
 * challenge; account ids, bearer tokens, credit ids, and idempotency keys stay
 * in memory on the host.
 */
export function createCodexResetCreditService(options) {
  const getAuth = options.getAuth
  const readCredential = options.readCredential
  const usageReader = options.usageReader
  const fetchReset = options.fetch ?? fetch
  const now = options.now ?? Date.now
  const randomUUID = options.randomUUID ?? nodeRandomUUID
  const confirmDelayMs = options.confirmDelayMs ?? DEFAULT_CONFIRM_DELAY_MS
  const challengeTtlMs = options.challengeTtlMs ?? DEFAULT_CHALLENGE_TTL_MS
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const challenges = new Map()
  const creditRefs = new Map()
  let creditRefSequence = 0

  const rememberCreditRef = (accountId, credit) => {
    for (const [ref, stored] of creditRefs) {
      if (stored.accountId !== accountId || stored.creditId !== credit.creditId) continue
      creditRefs.delete(ref)
      creditRefs.set(ref, stored)
      return ref
    }
    const ref = `${randomUUID()}-${++creditRefSequence}`
    creditRefs.set(ref, {
      accountId,
      creditId: credit.creditId,
    })
    while (creditRefs.size > 64) creditRefs.delete(creditRefs.keys().next().value)
    return ref
  }

  const publicCredit = (accountId, credit) => ({
    ref: rememberCreditRef(accountId, credit),
    ...(credit.title === undefined ? {} : { name: credit.title }),
    ...(credit.creditExpiresAt === undefined ? {} : { expiresAt: credit.creditExpiresAt }),
  })

  const resolveCredentials = async signal => credentialsOf(await readSubscriptionCredentials(getAuth, readCredential, signal))

  const readDetails = async (signal, credentials) => {
    const { access, accountId } = credentials ?? await resolveCredentials(signal)
    const response = await fetchReset(CODEX_RESET_CREDITS_URL, {
      method: 'GET',
      redirect: 'error',
      headers: {
        authorization: `Bearer ${access}`,
        'chatgpt-account-id': accountId,
        ...fedrampHeaders(access),
        accept: 'application/json',
        'cache-control': 'no-store',
        'user-agent': USER_AGENT,
      },
      signal: requestSignal(signal, timeoutMs),
    })
    if (!response.ok) {
      throw new Error(await authFailureMessage(response) ?? `ChatGPT quota reset request failed (HTTP ${response.status})`)
    }
    let raw
    try { raw = await response.json() } catch { throw new Error('ChatGPT returned unreadable quota reset details') }
    return { accountId, details: parseDetails(raw, now()) }
  }

  return Object.freeze({
    async inspect({ signal } = {}) {
      const { accountId, details } = await readDetails(signal)
      return {
        availableCount: details.availableCount,
        credits: details.credits.map(credit => publicCredit(accountId, credit)),
        ...(details.credits[0]?.creditExpiresAt === undefined ? {} : { nextExpiresAt: details.credits[0].creditExpiresAt }),
      }
    },

    async prepare({ creditRef, signal } = {}) {
      const credentials = await resolveCredentials(signal)
      for (const [challengeId, challenge] of challenges) {
        if (challenge.accountId === credentials.accountId && challenge.uncertain === false
          && challenge.creditRef === creditRef) {
          if (now() > challenge.expiresAt) {
            challenges.delete(challengeId)
          } else {
            return {
              challengeId,
              availableCount: challenge.availableCount,
              readyAt: challenge.readyAt,
              expiresAt: challenge.expiresAt,
              ...(challenge.creditExpiresAt === undefined ? {} : { creditExpiresAt: challenge.creditExpiresAt }),
              ...(challenge.title === undefined ? {} : { title: challenge.title }),
              ...(challenge.description === undefined ? {} : { description: challenge.description }),
            }
          }
        }
        if (challenge.accountId !== credentials.accountId || challenge.uncertain !== true
          || (creditRef !== undefined && challenge.creditRef !== creditRef)) continue
        if (now() > challenge.expiresAt) {
          challenges.delete(challengeId)
          continue
        }
        return {
          challengeId,
          availableCount: challenge.availableCount,
          readyAt: challenge.readyAt,
          expiresAt: challenge.expiresAt,
          ...(challenge.creditExpiresAt === undefined ? {} : { creditExpiresAt: challenge.creditExpiresAt }),
          ...(challenge.title === undefined ? {} : { title: challenge.title }),
          ...(challenge.description === undefined ? {} : { description: challenge.description }),
        }
      }
      const { accountId, details } = await readDetails(signal, credentials)
      let selected = details.credits[0]
      if (creditRef !== undefined) {
        const reference = typeof creditRef === 'string' ? creditRefs.get(creditRef) : undefined
        if (reference === undefined || reference.accountId !== accountId) {
          throw new Error('This quota reset confirmation is no longer valid')
        }
        selected = details.credits.find(credit => credit.creditId === reference.creditId)
        if (selected === undefined) throw new Error('This quota reset confirmation is no longer valid')
      }
      if (selected === undefined) throw new Error('No usable quota reset is available')
      const preparedAt = now()
      const readyAt = preparedAt + confirmDelayMs
      const expiresAt = Math.min(preparedAt + challengeTtlMs, selected.creditExpiresAt ?? Number.MAX_SAFE_INTEGER)
      if (expiresAt <= readyAt) throw new Error('The available quota reset expires too soon')
      const challengeId = randomUUID()
      challenges.set(challengeId, {
        state: 'prepared',
        accountId,
        creditRef,
        creditId: selected.creditId,
        redeemRequestId: randomUUID(),
        readyAt,
        expiresAt,
        availableCount: details.availableCount,
        creditExpiresAt: selected.creditExpiresAt,
        title: selected.title,
        description: selected.description,
        uncertain: false,
      })
      return {
        challengeId,
        availableCount: details.availableCount,
        readyAt,
        expiresAt,
        ...(selected.creditExpiresAt === undefined ? {} : { creditExpiresAt: selected.creditExpiresAt }),
        ...(selected.title === undefined ? {} : { title: selected.title }),
        ...(selected.description === undefined ? {} : { description: selected.description }),
      }
    },

    async consume({ challengeId, acknowledged, signal } = {}) {
      const challenge = typeof challengeId === 'string' ? challenges.get(challengeId) : undefined
      if (challenge === undefined) throw new Error('This quota reset confirmation is no longer valid')
      if (challenge.state === 'pending') throw new Error('This quota reset is already in progress')
      if (now() < challenge.readyAt) throw new Error('Wait before confirming this quota reset')
      if (now() > challenge.expiresAt) {
        challenges.delete(challengeId)
        throw new Error('This quota reset confirmation is no longer valid')
      }
      if (acknowledged !== true) throw new Error('You must acknowledge that this may consume one quota reset')

      // Set the gate synchronously before the first await so rapid clicks and
      // concurrent RPC calls can never create more than one provider POST.
      challenge.state = 'pending'
      let retryable = challenge.uncertain === true
      try {
        const { access, accountId } = await resolveCredentials(signal)
        if (accountId !== challenge.accountId) {
          retryable = false
          throw new Error('The signed-in ChatGPT account changed')
        }
        if (challenge.uncertain) {
          // A lost response may mean the credit was already spent. Never replace
          // the original redemption id or retry without both authoritative reads.
          let usage, details
          try {
            usage = await usageReader.read({ force:true, signal })
            details = (await readDetails(signal, { access, accountId })).details
          } catch {
            signal?.throwIfAborted()
            throw new Error(UNCERTAIN_RESET_RESULT)
          }
          signal?.throwIfAborted()
          if (!Array.isArray(usage?.rateLimits) || !usage.rateLimits.length ||
              !details.credits.some(credit => credit.creditId === challenge.creditId) ||
              (Number.isInteger(usage.resetCredits?.availableCount) && usage.resetCredits.availableCount < 1)) {
            throw new Error(UNCERTAIN_RESET_RESULT)
          }
          if (challenges.get(challengeId) !== challenge || now() > challenge.expiresAt ||
              (await resolveCredentials(signal)).accountId !== accountId) {
            retryable = false
            throw new Error('This quota reset confirmation is no longer valid')
          }
          signal?.throwIfAborted()
        }
        let response
        try {
          response = await fetchReset(CODEX_RESET_CONSUME_URL, {
            method: 'POST',
            redirect: 'error',
            headers: {
              authorization: `Bearer ${access}`,
              'chatgpt-account-id': accountId,
              ...fedrampHeaders(access),
              accept: 'application/json',
              'content-type': 'application/json',
              'cache-control': 'no-store',
              'user-agent': USER_AGENT,
            },
            body: JSON.stringify({
              redeem_request_id: challenge.redeemRequestId,
              credit_id: challenge.creditId,
            }),
            signal: requestSignal(signal, timeoutMs),
          })
        } catch {
          retryable = true
          throw new Error(UNCERTAIN_RESET_RESULT)
        }
        if (!response.ok) {
          if (response.status >= 500) {
            retryable = true
            throw new Error(UNCERTAIN_RESET_RESULT)
          }
          if (response.status !== 401 && response.status !== 403) retryable = false
          throw new Error(await authFailureMessage(response) ?? `ChatGPT quota reset request failed (HTTP ${response.status})`)
        }
        let raw
        try { raw = await response.json() } catch {
          retryable = true
          throw new Error(UNCERTAIN_RESET_RESULT)
        }
        let result
        try { result = parseConsumeResult(raw) } catch {
          retryable = true
          throw new Error(UNCERTAIN_RESET_RESULT)
        }
        retryable = false
        usageReader.clear()
        return result
      } finally {
        if (retryable && now() <= challenge.expiresAt) {
          challenge.state = 'prepared'
          challenge.uncertain = true
        }
        else challenges.delete(challengeId)
      }
    },

    clear() {
      challenges.clear()
      creditRefs.clear()
    },
  })
}
