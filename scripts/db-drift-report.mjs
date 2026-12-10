#!/usr/bin/env node
/**
 * Compare the committed character DB (git HEAD) with the working tree after
 * `node scripts/sync-skeydb.mjs`, and print a Markdown report of new or
 * removed awakeners, wheels, covenants and posses. Used by the weekly
 * check-character-db workflow; exits 0 either way.
 */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const groups = ['awakeners', 'wheels', 'covenants', 'posses']
const idsOf = (data) => new Map((Array.isArray(data) ? data : Object.values(data)).map((r) => [r.id, r.name]))

const lines = []
let added = 0
for (const g of groups) {
  const file = `db/${g}.json`
  const before = idsOf(JSON.parse(execFileSync('git', ['show', `HEAD:${file}`], { encoding: 'utf8', maxBuffer: 1 << 28 })))
  const after = idsOf(JSON.parse(fs.readFileSync(file, 'utf8')))
  const plus = [...after].filter(([id]) => !before.has(id))
  const minus = [...before].filter(([id]) => !after.has(id))
  added += plus.length
  lines.push(`- ${g}: ${before.size} → ${after.size}`)
  for (const [id, name] of plus) lines.push(`  - 추가: ${name} (${id})`)
  for (const [id, name] of minus) lines.push(`  - 삭제: ${name} (${id})`)
}
console.log(lines.join('\n'))
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `added=${added}\n`)
