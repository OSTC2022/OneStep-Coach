import assert from 'node:assert/strict'
import {
  cleanNutritionCoachReply,
  parseNutritionLogTag,
  parseNutritionLogUpdateTag,
} from '../lib/nutrition-chat.ts'

// 1) 닫히지 않은(중간에 잘린) NUTRITION_LOG 태그는 응답 끝까지 제거된다.
const truncatedLog = [
  '오늘 닭가슴살 2개 드셨네요. 단백질 46g 정도로 잘 챙기셨어요.',
  '',
  '<!--NUTRITION_LOG:[{"name":"닭가슴살 2개","kcal":220,"carb_g":0,"protein_g":46,"fat_g":2},{"name":"사과 1개","kcal":100,"carb_g":25',
].join('\n')
const cleanedLog = cleanNutritionCoachReply(truncatedLog)
assert.equal(cleanedLog, '오늘 닭가슴살 2개 드셨네요. 단백질 46g 정도로 잘 챙기셨어요.')
assert.ok(!cleanedLog.includes('NUTRITION_LOG'))
assert.ok(!cleanedLog.includes('<!--'))
assert.ok(!cleanedLog.includes('{"name"'))

// 2) 닫히지 않은 NUTRITION_LOG_UPDATE 태그도 제거된다.
const truncatedUpdate = [
  '아, 닭가슴살 44g이 아니라 단백질 44g 기준이었네요. 기록 바로잡았어요.',
  '<!--NUTRITION_LOG_UPDATE:[{"target":"닭가슴살 44g","name":"닭가슴살 200g',
].join('\n')
assert.equal(
  cleanNutritionCoachReply(truncatedUpdate),
  '아, 닭가슴살 44g이 아니라 단백질 44g 기준이었네요. 기록 바로잡았어요.',
)

// 3) 완성된 태그(공백 변형 포함)는 기존처럼 제거된다.
const completeTags = [
  '잘 드셨어요. 오늘 흐름 좋아요.',
  '<!--NUTRITION_LOG_UPDATE:[{"target":"닭가슴살 44g","name":"닭가슴살 200g","kcal":200,"carb_g":0,"protein_g":44,"fat_g":2}]-->',
  '<!-- NUTRITION_LOG:[{"name":"사과 1개","kcal":100,"carb_g":25,"protein_g":0,"fat_g":0}]-->',
].join('\n')
assert.equal(cleanNutritionCoachReply(completeTags), '잘 드셨어요. 오늘 흐름 좋아요.')

// 4) <!-- 없이 NUTRITION_LOG: 로 시작하는 미완성 태그도 제거된다.
const bareTag = '단백질 위주로 잘 드셨습니다.\nNUTRITION_LOG:[{"name":"닭가슴살 2개","kcal":220'
assert.equal(cleanNutritionCoachReply(bareTag), '단백질 위주로 잘 드셨습니다.')

// 5) 태그 이름이 잘린 흔적(<!--NUTRITION_LOG_UP...)이나 주석 여는 부분이 잘린 조각도 남지 않는다.
assert.equal(cleanNutritionCoachReply('잘 드셨어요.\n<!--NUTRITION_LOG_UP'), '잘 드셨어요.')
assert.equal(cleanNutritionCoachReply('잘 드셨어요.\n<!-'), '잘 드셨어요.')
assert.equal(cleanNutritionCoachReply('잘 드셨어요.\n<!--nutrition_log:[{"name":"사과 1개"'), '잘 드셨어요.')

// 6) 본문 중간에 완성 태그가 있고 바로 뒤에 미완성 태그가 이어져도 본문만 남는다.
const mixed = '한 줄 요약.\n<!--NUTRITION_LOG:[{"name":"사과 1개","kcal":100}]-->\n<!--NUTRITION_LOG_UPDATE:[{"target":"닭'
assert.equal(cleanNutritionCoachReply(mixed), '한 줄 요약.')

// 7) 태그 파싱 자체는 완성 태그에 대해 기존과 동일하게 동작한다.
const exactTags = [
  '<!--NUTRITION_LOG_UPDATE:[{"target":"닭가슴살 44g","name":"닭가슴살 200g","kcal":200,"carb_g":0,"protein_g":44,"fat_g":2}]-->',
  '<!--NUTRITION_LOG:[{"name":"사과 1개","kcal":100,"carb_g":25,"protein_g":0,"fat_g":0}]-->',
].join('\n')
assert.deepEqual(parseNutritionLogTag(exactTags).map((d) => d.name), ['사과 1개'])
assert.deepEqual(parseNutritionLogUpdateTag(exactTags).map((d) => d.name), ['닭가슴살 200g'])
assert.equal(cleanNutritionCoachReply(`본문\n${exactTags}`), '본문')

// 8) 평범한 답변은 그대로 유지된다.
assert.equal(
  cleanNutritionCoachReply('지금 페이스면 적자가 잘 쌓이고 있어요. 단백질만 조금 더 챙기면 돼요.'),
  '지금 페이스면 적자가 잘 쌓이고 있어요. 단백질만 조금 더 챙기면 돼요.',
)

console.log('verify-nutrition-chat-reply: ok')
