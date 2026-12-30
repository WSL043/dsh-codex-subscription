// DSH 0.4 chooses local vs external before calling provider.start(). Route only
// explicit non-Codex requests owned by this plugin at that boundary, after DSH
// tool authorization and route preflight, while preserving DSH's allowlist and
// native recursion depth cap.

const CODEX_PROVIDER = 'openai-codex'

function isAuthorizedRoute(modelSelection, parentSelection, requested) {
  const allowed = modelSelection?.allowedRoutes?.(parentSelection)
  // When DSH exposes an explicit allowlist (including an empty array), never let
  // a stale defaultRoute override an allowlist denial.
  if (Array.isArray(allowed)) {
    return allowed.some(route => route?.provider === requested.provider && route?.model === requested.model)
  }
  const fallbackDefault = modelSelection?.defaultRoute?.()
  return fallbackDefault?.provider === requested.provider && fallbackDefault?.model === requested.model
}

function isNonNegativeSafeInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function installMixedRouting(service, provider, switcher, getModelSelection, warn, isEnabled = () => true) {
  const key = 'startActivation'
  const noop = () => {}
  if (typeof service?.resolveMaxDepth !== 'function' || typeof service.getProvider !== 'function') return noop
  let own
  let original
  let enabled = false

  async function activate(spec, ...rest) {
    const opts = spec?.agentOptions
    if (
      enabled
      && spec?.provider === provider.name
      && spec.delivery === 'parent'
      && typeof opts?.provider === 'string'
      && opts.provider.length > 0
      && opts.provider !== CODEX_PROVIDER
      && typeof opts?.model === 'string'
      && opts.model.length > 0
      && this.getProvider(provider.name) === provider
      && isEnabled()
    ) {
      const modelSelection = typeof getModelSelection === 'function' ? getModelSelection() : undefined
      const parentSelection = spec.parent?.model?.current?.()
      if (!isAuthorizedRoute(modelSelection, parentSelection, opts)) {
        throw new Error('Native subtask route not authorized by DSH')
      }
      if (this.getProvider('spawn')?.continuable !== true) {
        throw new Error('Native DSH spawn unavailable')
      }
      const nativeCap = switcher.nativeDepth(this)
      if (!isNonNegativeSafeInteger(nativeCap)) {
        throw new Error('Native DSH depth limit unavailable')
      }
      // Guard against non-numeric maxDepth (e.g. 'provider-managed') while never
      // relaxing a stricter numeric cap passed on the activation spec.
      const maxDepth = isNonNegativeSafeInteger(spec.maxDepth) ? Math.min(spec.maxDepth, nativeCap) : nativeCap
      spec = { ...spec, provider: 'spawn', maxDepth }
    }
    return Reflect.apply(original, this, [spec, ...rest])
  }

  try {
    own = Object.getOwnPropertyDescriptor(service, key)
    let desc = own
    for (let proto = Object.getPrototypeOf(service); proto && !desc; proto = Object.getPrototypeOf(proto)) {
      desc = Object.getOwnPropertyDescriptor(proto, key)
    }
    original = desc?.value
    if (typeof original !== 'function' || !desc.writable || own?.configurable === false) throw new Error('unwritable')
    Object.defineProperty(service, key, {
      configurable: true,
      writable: true,
      enumerable: own?.enumerable ?? false,
      value: activate,
    })
    enabled = true
  } catch {
    warn?.('Mixed subtask routing unavailable; retaining Codex-only behavior')
    return noop
  }

  return () => {
    enabled = false
    try {
      if (Object.getOwnPropertyDescriptor(service, key)?.value !== activate) return
      if (own) Object.defineProperty(service, key, own)
      else Reflect.deleteProperty(service, key)
    } catch {
      warn?.('Mixed subtask routing disabled but not detached')
    }
  }
}
