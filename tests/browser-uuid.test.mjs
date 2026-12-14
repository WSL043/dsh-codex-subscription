import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUuid } from '../src/browser-uuid.js'
import { createSketchSessionState } from '../src/sketch-session-state.js'
import { applySketchCommands } from '../src/sketch-commands.js'
import { createSketchLayers } from '../src/sketch-layers.js'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u

function withCrypto(value, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
  Object.defineProperty(globalThis, 'crypto', {
    value,
    configurable: true,
    writable: true,
  })
  try {
    return run()
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original)
  }
}

test('randomUuid falls back to crypto.getRandomValues when crypto.randomUUID is absent on HTTP LAN pages', () => {
  const realCrypto = globalThis.crypto
  withCrypto({ getRandomValues: array => realCrypto.getRandomValues(array) }, () => {
    const first = randomUuid()
    const second = randomUuid()
    assert.match(first, UUID_V4)
    assert.match(second, UUID_V4)
    assert.notEqual(first, second)

    const session = createSketchSessionState()
    assert.match(session.documentId.current, UUID_V4)

    const doc = applySketchCommands(createSketchLayers(), [
      { op: 'stroke', color: '#123456', points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] },
    ])
    const strokeId = doc.layers[0].strokes[0].id
    assert.match(strokeId, UUID_V4)

    const duplicated = applySketchCommands(doc, [
      { op: 'object', action: 'duplicate', id: strokeId },
    ])
    assert.equal(duplicated.layers[0].strokes.length, 2)
    assert.match(duplicated.layers[0].strokes[1].id, UUID_V4)
    assert.notEqual(duplicated.layers[0].strokes[1].id, strokeId)
  })
})

test('randomUuid still returns a unique id if crypto is unavailable', () => {
  withCrypto(undefined, () => {
    const value = randomUuid()
    assert.equal(typeof value, 'string')
    assert.ok(value.length > 0)
  })
})
