import { CONNECTOR_MODES, MAX_CONNECTOR_ACCOUNT_LENGTH } from './settings-contract.js'

export const connectorAccess = ['global', ...CONNECTOR_MODES]
export function validSource(value, child = false) {
  return value === 'global' || value === 'inference' || (child && value === 'parent') ||
    (typeof value === 'string' && value.startsWith('id:') && value.length > 3 && value.length <= MAX_CONNECTOR_ACCOUNT_LENGTH + 3)
}

export function connectorDefaults(input) {
  return {
    sessionConnectors: input?.sessionConnectors === true,
    childConnectors: input?.childConnectors === true,
    childConnectorSource: input?.childConnectorSource ?? 'global',
    childConnectorMode: input?.childConnectorMode ?? 'read',
  }
}

export function limitAccess(ceiling, requested) {
  if (!CONNECTOR_MODES.includes(ceiling)) return 'off'
  if (requested === 'global') return ceiling
  const index = Math.min(CONNECTOR_MODES.indexOf(ceiling), CONNECTOR_MODES.indexOf(requested))
  return CONNECTOR_MODES[index] ?? 'off'
}
