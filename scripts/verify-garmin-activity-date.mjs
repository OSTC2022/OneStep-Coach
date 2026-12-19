/**
 * Garmin startTimeInSeconds → KST logged_at 회귀
 * 실행: node scripts/verify-garmin-activity-date.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'

function garminActivityLocalDateKey(startTimeInSeconds) {
  const start = Number(startTimeInSeconds)
  if (!Number.isFinite(start) || start <= 0) {
    throw new Error('startTimeInSeconds required')
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(start * 1000))
}

function kstStamp(startTimeInSeconds) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(Number(startTimeInSeconds) * 1000))
}

const source = fs.readFileSync('lib/garmin/activity-parse.ts', 'utf8')
assert.equal(source.includes('start + offset'), false)
assert.match(source, /timeZone: 'Asia\/Seoul'/)
assert.match(source, /start \* 1000/)

assert.equal(kstStamp(1797682947), '2026-12-19, 21:22:27')
assert.equal(garminActivityLocalDateKey(1797682947), '2026-12-19')

const buggy = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date((1797682947 + 32400) * 1000))
assert.equal(buggy, '2026-12-20')

// 2026-12-19 15:00:00 KST = 06:00:00 UTC
const afternoon = Date.UTC(2026, 11, 19, 6, 0, 0) / 1000
assert.equal(garminActivityLocalDateKey(afternoon), '2026-12-19')

// 2026-12-19 23:59:00 KST = 14:59:00 UTC
const lateNight = Date.UTC(2026, 11, 19, 14, 59, 0) / 1000
assert.equal(garminActivityLocalDateKey(lateNight), '2026-12-19')

// 김준무 0.85km — 2026-12-19 12:33:33 KST
assert.equal(garminActivityLocalDateKey(1797651213), '2026-12-19')
// 김준무 10.11km — 2026-12-19 15:04:23 KST
assert.equal(garminActivityLocalDateKey(1797660263), '2026-12-19')

console.log('verify-garmin-activity-date: ok')
