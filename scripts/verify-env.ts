import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Validates that all environment variables read by the code via process.env.XYZ
 * are actually documented in .env.example, and vice versa.
 */
function walk(dir: string, fileList: string[] = []): string[] {
  const files = readdirSync(dir)
  for (const file of files) {
    const p = join(dir, file)
    if (statSync(p).isDirectory()) {
      walk(p, fileList)
    } else {
      if (p.endsWith('.ts') || p.endsWith('.tsx') || p.endsWith('.js') || p.endsWith('.mjs')) {
        fileList.push(p)
      }
    }
  }
  return fileList
}

function extractEnvVarsFromCode(files: string[]): Set<string> {
  const vars = new Set<string>()
  const regex = /process\.env\.([A-Z0-9_]+)/g
  
  for (const file of files) {
    const content = readFileSync(file, 'utf8')
    let match: RegExpExecArray | null
    while ((match = regex.exec(content)) !== null) {
      if (match[1]) {
        vars.add(match[1])
      }
    }
  }
  return vars
}

function extractEnvVarsFromExample(): Set<string> {
  const vars = new Set<string>()
  try {
    const content = readFileSync(join(process.cwd(), '.env.example'), 'utf8')
    for (const line of content.split('\n')) {
      const trimmed = line.trim()
      if (trimmed && !trimmed.startsWith('#')) {
        const key = trimmed.split('=')[0]
        if (key) vars.add(key)
      }
    }
  } catch (e) {
    console.warn('Could not read .env.example', e)
  }
  return vars
}

const IGNORED_VARS = new Set([
  'NODE_ENV',
  'PORT',
  'CI',
  'VERCEL',
  'NEXT_RUNTIME',
  'NEXT_PHASE',
  'TZ',
  'PWD',
  'USER',
  'NEXT_PUBLIC_APP_URL',
  'npm_lifecycle_event',
  'npm_package_version',
])

function main() {
  const srcFiles = walk(join(process.cwd(), 'src'))
  const codeVars = extractEnvVarsFromCode(srcFiles)
  const exampleVars = extractEnvVarsFromExample()
  
  const undocumented = [...codeVars].filter(v => !exampleVars.has(v) && !IGNORED_VARS.has(v))
  const unused = [...exampleVars].filter(v => !codeVars.has(v) && !IGNORED_VARS.has(v))
  
  let failed = false
  
  if (undocumented.length > 0) {
    console.error('❌ Environment variables read in code but missing from .env.example:')
    for (const v of undocumented) console.error(`   - ${v}`)
    failed = true
  }
  
  if (unused.length > 0) {
    console.error('❌ Environment variables in .env.example but never read in code:')
    for (const v of unused) console.error(`   - ${v}`)
    failed = true
  }
  
  if (failed) {
    process.exit(1)
  } else {
    console.log('✅ Environment variables matched successfully.')
    process.exit(0)
  }
}

main()
