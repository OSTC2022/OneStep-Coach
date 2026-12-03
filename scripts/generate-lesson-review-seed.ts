/**
 * lib/lesson-review/content.ts 의 기본 콘텐츠로 시드 SQL 을 만들어
 * supabase/add-lesson-review-system.sql 의 SEED 구간을 갱신한다.
 * 실행: npx tsx scripts/generate-lesson-review-seed.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_FOCUS_POINTS, DEFAULT_TRAINING_TYPES } from '../lib/lesson-review/content'

const q = (value: string) => `'${value.replace(/'/g, "''")}'`
const arr = (values: string[]) => `ARRAY[${values.map(q).join(', ')}]::TEXT[]`

const typeRows = DEFAULT_TRAINING_TYPES.map(
  (t) =>
    `  (${q(t.key)}, ${q(t.label)}, ${q(t.description)}, ${q(t.purpose)}, ${arr(t.effects)}, ${arr(t.soloCautions)}, ${q(t.defaultIntensity)}, ${t.sortOrder})`,
).join(',\n')

const focusRows = DEFAULT_FOCUS_POINTS.map(
  (f) =>
    `  (${q(f.key)}, ${q(f.label)}, ${q(f.reviewPoint)}, ${q(f.soloTip)}, ${q(f.drill.label)}, ${q(f.drill.detail)}, ${f.drill.durationMin}, ${f.sortOrder})`,
).join(',\n')

const seed = [
  '-- >>> SEED BEGIN (scripts/generate-lesson-review-seed.ts 가 생성)',
  'INSERT INTO public.lesson_training_types',
  '  (key, label, description, purpose, effects, solo_cautions, default_intensity, sort_order)',
  'VALUES',
  typeRows,
  'ON CONFLICT (key) DO NOTHING;',
  '',
  'INSERT INTO public.lesson_focus_points',
  '  (key, label, review_point, solo_tip, drill_label, drill_detail, drill_minutes, sort_order)',
  'VALUES',
  focusRows,
  'ON CONFLICT (key) DO NOTHING;',
  '-- <<< SEED END',
].join('\n')

const file = join(process.cwd(), 'supabase', 'add-lesson-review-system.sql')
const original = readFileSync(file, 'utf8')
const eol = original.includes('\r\n') ? '\r\n' : '\n'
const next = original.replace(
  /-- >>> SEED BEGIN[\s\S]*?-- <<< SEED END/,
  seed.replace(/\n/g, eol),
)
if (next === original) {
  console.log('변경 없음 (마커를 찾지 못했거나 이미 최신)')
} else {
  writeFileSync(file, next, 'utf8')
  console.log('시드 SQL 갱신 완료')
}
