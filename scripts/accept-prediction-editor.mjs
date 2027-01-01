// Run against the isolated React fixture with the installed DSH stylesheet.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChrome } from './support/cdp.mjs'
import '../tests/browser/build-prediction-fixture.mjs'

const page = await launchChrome({ width: 900, height: 650 })
try {
  await page.goto(pathToFileURL(resolve('.artifacts/prediction-layout/index.html')).href, { waitMs: 300 })
  const ready = 'window.predictionFixture?.snapshot().overlayCount === 1'
  await page.until(ready, 6000, 'first offline prediction')
  const measure = async action => page.eval(`(async () => {
    const card = document.querySelector('[data-composer-card]')
    const editor = card.querySelector('[data-composer-input]')
    const original = card.querySelector
    let scans = 0
    card.querySelector = function(selector) {
      if (selector.includes('data-composer-input')) scans++
      return original.call(this, selector)
    }
    try {
      await (${action.toString()})(card, editor, predictionFixture)
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
      return scans
    } finally { delete card.querySelector }
  })()`)
  assert.equal(await measure(async card => {
    const status = card.appendChild(document.createElement('span'))
    for (let i = 0; i < 100; i++) {
      status.textContent = String(i)
      status.contentEditable = String(i % 2 === 0)
      await Promise.resolve()
    }
    status.remove()
  }), 0, 'unrelated mutations should not rescan the card')
  assert.equal(await measure(async (_, editor) => {
    for (let i = 0; i < 10; i++) {
      editor.toggleAttribute('data-composer-input')
      await Promise.resolve()
    }
  }), 1, 'one scan per frame')
  assert.equal(await measure((_, editor) => { editor.contentEditable = 'false' }), 1)
  await page.until('predictionFixture.snapshot().overlayCount === 0', 3000, 'disabled editor')
  assert.equal(await measure((_, editor) => { editor.contentEditable = 'true' }), 1)
  assert.equal(await measure((_, editor, api) => api.replaceEditor()), 1)
  await page.until(ready, 6000, 'replacement editor')
  assert.equal(await measure(async (_, editor, api) => {
    editor.contentEditable = 'false'
    await Promise.resolve()
    api.setMounted(false)
  }), 0, 'cleanup must cancel pending work')
  await page.eval('predictionFixture.setMounted(true)')
  await page.until(ready, 6000, 'remounted editor')

  // A wider prediction can trigger both scrollbars; a narrower one wraps too soon.
  await measure((_, editor, api) => api.setWidth(600.5))
  const { editor, overlay } = await page.eval('predictionFixture.snapshot()')
  assert.equal(overlay.width, editor.width, 'prediction must fit the fractional editor width')

  // Sample the first frame after each resize, before a deferred layout can catch up.
  await page.send('Emulation.setScrollbarsHidden', { hidden: false })
  const frames = await page.eval(`(async () => {
    const scroll = document.querySelector('[data-input-scroll]')
    const samples = []
    await new Promise(requestAnimationFrame)
    for (const width of [480.5, 280.5, 240.5, 600.5]) {
      predictionFixture.setWidth(width)
      await new Promise(requestAnimationFrame)
      const { activeEditor, editor, overlay } = predictionFixture.snapshot()
      samples.push({ activeEditor, editor, overlay, overflow: scroll.scrollWidth - scroll.clientWidth })
    }
    return samples
  })()`)
  for (const frame of frames) {
    assert.ok(frame.activeEditor)
    assert.equal(frame.overlay.visibility, 'visible')
    assert.equal(frame.overflow, 0, 'resizing a focused prediction must not flash a scrollbar')
    assert.equal(frame.overlay.width, frame.editor.width, 'prediction must track the editor through a wrap')
    assert.ok(frame.overlay.height <= frame.editor.height, 'reserve wrapped height before paint')
  }
  assert.ok(frames.some(frame => frame.overlay.height > overlay.height), 'the prediction should wrap during resize')

  await measure((_, editor, api) => {
    editor.style.boxSizing = 'content-box'
    api.setWidth(600.25)
  })
  const resized = await page.eval('predictionFixture.snapshot()')
  assert.equal(resized.overlay.width, resized.editor.width, 'prediction must include editor padding exactly once')

  assert.deepEqual(await page.eval('predictionFixture.snapshot().records.errors'), [])
  assert.deepEqual(page.problems, [])
  console.log('PASS: 100 unrelated updates, batched changes, disabled input, replacement, remount and focused resizing')
} finally {
  await page.close()
}
