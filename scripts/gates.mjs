import { spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { runG12 } from './check-g12.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

function toRel(filePath, baseDir = ROOT) {
  const abs = path.isAbsolute(filePath) ? filePath : path.resolve(baseDir, filePath)
  return path.relative(ROOT, abs).split(path.sep).join('/')
}

function runCmd(cmd, args, cwd = ROOT) {
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  return {
    status: res.status ?? 1,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  }
}

function checkG1() {
  const lines = []
  for (const pkg of ['api', 'web']) {
    const pkgDir = path.join(ROOT, pkg)
    const tscBin = path.join(pkgDir, 'node_modules/.bin/tsc')
    const res = runCmd(tscBin, ['--noEmit', '--pretty', 'false'], pkgDir)
    if (res.status !== 0) {
      const output = `${res.stdout}\n${res.stderr}`
      let foundFile = false
      for (const line of output.split(/\r?\n/)) {
        const match = line.match(/^([^(\s]+\.(?:ts|tsx|mts|cts))\(\d+,\d+\):\s+error\s+TS\d+:/)
        if (match) {
          foundFile = true
          lines.push(`G1 ${toRel(match[1], pkgDir)}`)
        }
      }
      if (!foundFile) {
        lines.push(`G1 ${pkg}/tsconfig.json`)
      }
    }
  }
  return lines
}

function checkG2AndG5() {
  const g2 = []
  const g5 = []
  const eslintBin = path.join(ROOT, 'node_modules/.bin/eslint')
  const res = runCmd(eslintBin, ['--max-warnings=0', '--format', 'json', 'api/src', 'web/src'], ROOT)
  let parsed = null
  try {
    parsed = JSON.parse(res.stdout)
  } catch {
    if (res.status !== 0) {
      g2.push('G2 eslint.config.mjs')
    }
    return { g2, g5 }
  }

  for (const entry of parsed) {
    const rel = toRel(entry.filePath)
    for (const msg of entry.messages || []) {
      if (typeof msg.message === 'string' && msg.message.startsWith('[G5]')) {
        g5.push(`G5 ${rel}`)
      } else {
        g2.push(`G2 ${rel}`)
      }
    }
  }
  return { g2, g5 }
}

function checkG3() {
  const lines = []
  const apiDir = path.join(ROOT, 'api')
  const vitestBin = path.join(apiDir, 'node_modules/.bin/vitest')
  const reportFile = path.join(os.tmpdir(), `balcao-vitest-${process.pid}-${Date.now()}.json`)
  try {
    const res = runCmd(vitestBin, ['run', '--reporter=json', `--outputFile=${reportFile}`], apiDir)
    if (res.status === 0) return lines

    let parsed = null
    if (fs.existsSync(reportFile)) {
      try {
        parsed = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
      } catch {
        parsed = null
      }
    }

    if (parsed && Array.isArray(parsed.testResults)) {
      for (const suite of parsed.testResults) {
        if (suite.status === 'failed' && suite.name) {
          lines.push(`G3 ${toRel(suite.name, apiDir)}`)
        }
      }
    }

    if (lines.length === 0) {
      const combined = `${res.stdout}\n${res.stderr}`
      const matches = combined.match(/src\/[^\s:'")]+?\.test\.ts/g) || []
      for (const m of matches) {
        lines.push(`G3 ${toRel(m, apiDir)}`)
      }
      if (lines.length === 0) {
        lines.push('G3 api/vitest.config.mts')
      }
    }
    return lines
  } finally {
    try {
      if (fs.existsSync(reportFile)) fs.unlinkSync(reportFile)
    } catch {
      // ignora erro de limpeza temporária
    }
  }
}

function checkDepCruise() {
  const lines = []
  const bin = path.join(ROOT, 'node_modules/.bin/depcruise')
  const res = runCmd(bin, ['--config', '.dependency-cruiser.cjs', '--output-type', 'json', 'api/src', 'web/src'], ROOT)
  let parsed = null
  try {
    parsed = JSON.parse(res.stdout)
  } catch {
    if (res.status !== 0) {
      lines.push('G4 .dependency-cruiser.cjs')
    }
    return lines
  }

  const violations = parsed?.summary?.violations || []
  for (const v of violations) {
    const ruleName = v.rule?.name || ''
    const idMatch = ruleName.match(/^(G\d+)/)
    const id = idMatch ? idMatch[1] : 'G4'
    if (v.from) {
      lines.push(`${id} ${toRel(v.from)}`)
    }
    if (id === 'G9' && Array.isArray(v.cycle)) {
      for (const hop of v.cycle) {
        const hopName = typeof hop === 'string' ? hop : hop?.name
        if (hopName) lines.push(`G9 ${toRel(hopName)}`)
      }
    }
  }
  return lines
}

function checkG10() {
  const lines = []
  const bin = path.join(ROOT, 'node_modules/.bin/knip')
  for (const pkg of ['api', 'web']) {
    const pkgDir = path.join(ROOT, pkg)
    const cfg = path.join(ROOT, `knip.${pkg}.json`)
    const res = runCmd(bin, ['--config', cfg, '--directory', pkgDir, '--reporter', 'json'], ROOT)
    let parsed = null
    try {
      parsed = JSON.parse(res.stdout)
    } catch {
      if (res.status !== 0) {
        lines.push(`G10 knip.${pkg}.json`)
      }
      continue
    }

    for (const file of parsed.files || []) {
      lines.push(`G10 ${toRel(file, pkgDir)}`)
    }

    for (const issue of parsed.issues || []) {
      const rel = toRel(issue.file, pkgDir)
      for (const dep of issue.dependencies || []) {
        lines.push(`G10 ${rel} (${dep.name})`)
      }
      for (const dep of issue.devDependencies || []) {
        lines.push(`G10 ${rel} (${dep.name})`)
      }
      for (const dep of issue.optionalPeerDependencies || []) {
        lines.push(`G10 ${rel} (${dep.name})`)
      }
      for (const dep of issue.unlisted || []) {
        lines.push(`G10 ${rel} (${dep.name})`)
      }
      const symbolBuckets = ['exports', 'types', 'nsExports', 'nsTypes', 'enumMembers', 'duplicates']
      for (const bucket of symbolBuckets) {
        if (Array.isArray(issue[bucket]) && issue[bucket].length > 0) {
          lines.push(`G10 ${rel}`)
        }
      }
    }
  }
  return lines
}

const allViolations = []

const g1 = checkG1()
allViolations.push(...g1)

const { g2, g5 } = checkG2AndG5()
allViolations.push(...g2, ...g5)

const g3 = checkG3()
allViolations.push(...g3)

const depViolations = checkDepCruise()
allViolations.push(...depViolations)

const g10 = checkG10()
allViolations.push(...g10)

const g12 = runG12(ROOT)
allViolations.push(...g12)

const unique = [...new Set(allViolations)].sort((a, b) => {
  const numA = Number((a.match(/^G(\d+)/) || [0, 999])[1])
  const numB = Number((b.match(/^G(\d+)/) || [0, 999])[1])
  if (numA !== numB) return numA - numB
  return a.localeCompare(b)
})

if (unique.length === 0) {
  console.log('Gates OK: todas as 12 invariantes (G1-G12) passaram sem violações.')
  process.exit(0)
}

console.log(`Gates falharam (${unique.length} violações):`)
for (const line of unique) {
  console.log(line)
}
process.exit(1)
