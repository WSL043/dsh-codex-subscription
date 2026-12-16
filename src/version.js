import packageJson from '../package.json' with { type: 'json' }

export const PACKAGE_VERSION = packageJson.version
export const CODEX_CLIENT_VERSION = '0.178.0'
export const USER_AGENT = `dsh-codex-subscription/${PACKAGE_VERSION}`
