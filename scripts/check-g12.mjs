import fs from 'fs'
import path from 'path'
import ts from 'typescript'

const FORBIDDEN_PATTERN = /\b(localhost|127\.0\.0\.1)\b|\/tmp\/balcao/i

function walk(dir, results = []) {
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(full, results)
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full)
    }
  }
  return results
}

export function runG12(rootDir) {
  const violations = []
  const roots = [path.join(rootDir, 'api/src'), path.join(rootDir, 'web/src')]

  for (const base of roots) {
    for (const file of walk(base)) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/')
      if (rel.startsWith('api/src/config/') || rel.startsWith('web/src/config/')) continue
      if (rel.endsWith('.test.ts') || rel.endsWith('.test.tsx')) continue

      const content = fs.readFileSync(file, 'utf8')
      const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true)
      let matched = false

      function visit(node) {
        if (matched) return
        if (
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node)
        ) {
          if (FORBIDDEN_PATTERN.test(node.text)) {
            matched = true
            return
          }
        }
        ts.forEachChild(node, visit)
      }

      visit(sourceFile)
      if (matched) {
        violations.push(`G12 ${rel}`)
      }
    }
  }

  return violations
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
  const violations = runG12(rootDir)
  for (const v of violations) console.log(v)
  process.exit(violations.length > 0 ? 1 : 0)
}
