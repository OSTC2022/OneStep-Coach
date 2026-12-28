#!/usr/bin/env node
/**
 * 1단계 QA — 타입 검사 게이트 (`tsc --noEmit` · 기존 오류 기준선 대비 신규 0)
 *
 *  · 이 저장소는 `next.config.mjs` 의 `typescript.ignoreBuildErrors: true` 때문에 Vercel 빌드가
 *    타입 오류를 막지 않는다. 그래서 기존 코드에 이미 타입 오류(기준선)가 남아 있다.
 *  · 전체 `tsc --noEmit` 를 그대로 게이트로 쓰면 기존 오류 때문에 모든 PR 이 실패하므로,
 *    ESLint 의 `eslint-suppressions.json` 과 같은 방식으로 기존 오류는 `tsc-baseline.json` 에
 *    기준선으로 기록하고 **이번 변경으로 새로 생긴 오류만** 실패시킨다.
 *  · 오류는 파일·줄 번호가 아니라 (파일 | 오류코드 | 메시지 앞 80자) 로 묶어 세어,
 *    무관한 코드 수정으로 줄 번호가 밀려도 기존 오류가 새 오류로 오인되지 않게 한다.
 *  · 기준선 갱신(기존 오류를 의도적으로 정리했거나 새로 기준을 잡을 때): `npm run typecheck:baseline`
 *
 *  사용: node scripts/typecheck-gate.mjs            (검문 — 신규 오류 있으면 exit 1)
 *        node scripts/typecheck-gate.mjs --update  (기준선 파일 tsc-baseline.json 다시 생성)
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE_PATH = path.join(ROOT, 'tsc-baseline.json')
const UPDATE = process.argv.includes('--update')
const MAX_SHOWN = 40
const KEY_MESSAGE_LENGTH = 80

function parseDiagnostics(output) {
  const counts = new Map()
  const samples = new Map()
  const unparsedErrors = []
  for (const line of output.split(/\r?\n/)) {
    const m = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line)
    if (m) {
      const [, file, , , code, message] = m
      const key = `${file} | ${code} | ${message.slice(0, KEY_MESSAGE_LENGTH)}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
      if (!samples.has(key)) samples.set(key, line)
      continue
    }
    if (/error TS\d+:/.test(line)) unparsedErrors.push(line)
  }
  return { counts, samples, unparsedErrors }
}

function summarize(counts) {
  let total = 0
  for (const count of counts.values()) total += count
  return { total }
}

function main() {
  const tscBin = path.join(ROOT, 'node_modules/typescript/bin/tsc')
  const result = spawnSync(
    process.execPath,
    [tscBin, '--noEmit', '--incremental', 'false', '--pretty', 'false'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )

  if (result.error) {
    console.error('[typecheck-gate] tsc 실행 실패:', result.error.message)
    process.exit(1)
  }
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
  const { counts, samples, unparsedErrors } = parseDiagnostics(output)

  // 설정 오류(TS5xxx: tsconfig 문제, 파일 없음 등)는 기준선 대상이 아니다 — 항상 실패
  if (unparsedErrors.length > 0) {
    console.error('[typecheck-gate] tsc 설정/전역 오류:')
    for (const line of unparsedErrors.slice(0, MAX_SHOWN)) console.error('  ' + line)
    process.exit(1)
  }

  // tsc 가 오류 진단을 하나도 못 내고 비정상 종료(크래시·OOM 등)한 경우
  if (result.status !== 0 && result.status !== 1 && result.status !== 2 && counts.size === 0) {
    console.error(`[typecheck-gate] tsc 비정상 종료 (exit ${result.status})`)
    console.error(output.slice(-2000))
    process.exit(1)
  }

  const current = summarize(counts)

  if (UPDATE) {
    const baseline = {
      _comment:
        'tsc --noEmit 기존 타입 오류 기준선. ESLint eslint-suppressions.json 과 같은 방식 — 이 기준을 넘는 새 오류만 CI 가 실패시킨다. 갱신: npm run typecheck:baseline',
      total: current.total,
      counts: Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b))),
    }
    writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n', 'utf8')
    console.log(
      `[typecheck-gate] 기준선 갱신 완료 — tsc --noEmit 오류 ${current.total}건 (${counts.size}종) → tsc-baseline.json`,
    )
    process.exit(0)
  }

  if (!existsSync(BASELINE_PATH)) {
    console.error('[typecheck-gate] tsc-baseline.json 이 없습니다. `npm run typecheck:baseline` 으로 기준선을 먼저 만들어 커밋하세요.')
    process.exit(1)
  }

  const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
  const baseCounts = baseline.counts ?? {}
  const baseTotal = Number(baseline.total ?? 0)

  const newErrors = []
  for (const [key, count] of counts) {
    const allowed = Number(baseCounts[key] ?? 0)
    if (count > allowed) newErrors.push({ key, added: count - allowed, sample: samples.get(key) })
  }
  let fixed = 0
  for (const [key, allowed] of Object.entries(baseCounts)) {
    const now = counts.get(key) ?? 0
    if (now < Number(allowed)) fixed += Number(allowed) - now
  }

  const addedTotal = newErrors.reduce((sum, item) => sum + item.added, 0)
  console.log(
    `[typecheck-gate] tsc --noEmit — 현재 오류 ${current.total}건 / 기준선 ${baseTotal}건 · 신규 ${addedTotal}건 · 해소 ${fixed}건`,
  )

  if (newErrors.length > 0) {
    console.error('[typecheck-gate] ❌ 이번 변경으로 새로 생긴 타입 오류:')
    for (const item of newErrors.slice(0, MAX_SHOWN)) {
      console.error(`  (+${item.added}) ${item.sample}`)
    }
    if (newErrors.length > MAX_SHOWN) {
      console.error(`  … 외 ${newErrors.length - MAX_SHOWN}종`)
    }
    process.exit(1)
  }

  console.log('[typecheck-gate] ✅ 신규 타입 오류 0건')
  process.exit(0)
}

main()
