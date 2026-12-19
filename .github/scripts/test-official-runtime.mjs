import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { testFiles } from '../../scripts/test-groups.mjs'
import { TEST_DEPENDENCIES } from './prepare-official-test-dependencies.mjs'

const source = fileURLToPath(new URL('../../', import.meta.url))
const runner = resolve(process.argv[2])
if (!process.argv[3]) throw new Error('Explicit locked test dependency directory is required')
const testDependencies = resolve(process.argv[3])
const dependencies = join(runner, 'node_modules', '.pnpm', 'node_modules')
if (!existsSync(dependencies)) throw new Error('Official pnpm runtime dependencies are missing')
// Keep resolution beside pnpm's real hoisted directory. Aliasing that directory
// through a junction can break its relative package links on Windows runners.
const probe = mkdtempSync(join(runner, 'node_modules', '.pnpm', 'subscription-tests-'))
try {
  for (const name of ['src', 'tests', 'scripts', 'native', 'locale', 'docs/plugin', 'package.json', 'cordis.patch.yml']) {
    cpSync(join(source, name), join(probe, name), { recursive: true })
  }
  if (process.env.DSH_TEST_CONNECTION_BASELINE) {
    cpSync(resolve(process.env.DSH_TEST_CONNECTION_BASELINE), join(probe, 'src/subscription-connection.js'))
  }
  // Release checkouts intentionally have no node_modules. Test utilities and
  // plugin-owned transports use the frozen checkout graph, just as the package does.
  // DSH packages still resolve from the official runner's own cohort.
  mkdirSync(join(probe, 'node_modules'), { recursive: true })
  const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
  for (const name of TEST_DEPENDENCIES) {
    const dependency = realpathSync(join(testDependencies, 'node_modules', name))
    const expected = manifest.dependencies?.[name] ?? manifest.devDependencies?.[name]
    const installed = JSON.parse(readFileSync(join(dependency, 'package.json'), 'utf8'))
    if (installed.name !== name || installed.version !== expected) throw new Error(`Locked test dependency mismatch: ${name}`)
    // Keep transitive resolution adjacent to the actual pnpm package directory.
    symlinkSync(dependency, join(probe, 'node_modules', name), process.platform === 'win32' ? 'junction' : 'dir')
  }
  const selected = process.argv.slice(4)
  const result = spawnSync(process.execPath, ['--test', ...(selected.length ? selected : testFiles('behavior'))], { cwd: probe, stdio: 'inherit' })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  rmSync(probe, { recursive: true, force: true })
}
