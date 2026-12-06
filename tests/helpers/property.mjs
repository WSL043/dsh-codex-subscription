// Deterministic zero-dependency property-based testing harness.
// Every failure reports the exact seed, iteration index, and failing witness.

export function createRng(seed = 0x5EED_330B) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int(min, max) { return min + Math.floor(next() * (max - min + 1)) },
    bool(p = 0.5) { return next() < p },
    oneOf(list) { return list[Math.floor(next() * list.length)] },
    subset(list) { return list.filter(() => next() < 0.5) },
    shuffle(list) {
      const out = list.slice()
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[out[i], out[j]] = [out[j], out[i]]
      }
      return out
    },
    string(alphabet, minLen, maxLen) {
      const len = minLen + Math.floor(next() * (maxLen - minLen + 1))
      let out = ''
      for (let i = 0; i < len; i++) out += alphabet[Math.floor(next() * alphabet.length)]
      return out
    },
  }
}

export async function forAll(name, { seed = 0x330B_1001, runs = 200 } = {}, generate, check) {
  const rng = createRng(seed)
  for (let i = 0; i < runs; i++) {
    const sample = generate(rng, i)
    try {
      await check(sample, i)
    } catch (error) {
      const witness = (() => { try { return JSON.stringify(sample) } catch { return String(sample) } })()
      const wrapped = new Error(`Property "${name}" failed at seed=0x${seed.toString(16)} run=${i}\nWitness: ${witness}\nCause: ${error?.message ?? error}`)
      wrapped.cause = error
      throw wrapped
    }
  }
}
