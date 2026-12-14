// Both execution presets are DSH selections, not native Pi thinking levels.
const providerId = 'openai-codex'

export function wrapExecutionAdapter(adapter, { describe, capture, stream }) {
  return new Proxy(adapter, { get(target, property) {
    const value = Reflect.get(target, property, target)
    if (property === 'resolveModel' && typeof value === 'function') return async (...args) => args[0] === providerId ? describe(await value.apply(target, args)) : value.apply(target, args)
    if (property === 'prepareCall' && typeof value === 'function') return async (...args) => {
      const call = await value.apply(target, args)
      if (args[0] !== providerId) return call
      const captured = capture(args[1])
      return { ...call, model: describe(call.model), stream: options => stream(input => call.stream(input), options, captured) }
    }
    if (property === 'stream' && typeof value === 'function') return options => stream(input => value.call(target, input), options,
      capture(options.model))
    return typeof value === 'function' ? value.bind(target) : value
  } })
}

// Always set the scope, even for nested ordinary / auxiliary requests.
export async function* scopedStream(scope, state, factory, input) {
  const iterator = scope.run(state, () => factory(input)[Symbol.asyncIterator]())
  try {
    for (;;) {
      const next = await scope.run(state, () => iterator.next())
      if (next.done) return next.value
      yield next.value
    }
  } finally { await scope.run(state, () => iterator.return?.()) }
}
