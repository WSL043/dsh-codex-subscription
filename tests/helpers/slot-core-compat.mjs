import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as slotsRoot from '@deepseek-ai/dsh-client-ui-slots'

function loadSlotCore() {
  if (typeof slotsRoot.SlotCore === 'function') return slotsRoot.SlotCore
  const require = createRequire(import.meta.url)
  const clientPath = require.resolve('@deepseek-ai/dsh-client-ui-slots/client')
  const clientRequire = createRequire(clientPath)
  const code = readFileSync(clientPath, 'utf8')
  let exported
  const fakeWindow = {
    __ModuleLoader__: {
      load({ factory }) {
        exported = factory(id => clientRequire(id))
      },
    },
  }
  new Function('window', code)(fakeWindow)
  if (typeof exported?.SlotCore !== 'function') {
    throw new Error('Could not resolve SlotCore from @deepseek-ai/dsh-client-ui-slots')
  }
  return exported.SlotCore
}

export const SlotCore = loadSlotCore()
