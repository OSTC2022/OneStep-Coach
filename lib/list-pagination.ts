export const LIST_PAGE_SIZE = 20
/** 회원 관리 — 클라이언트 검색·정렬용 전체 로드 상한 */
export const MEMBER_LIST_LOAD_LIMIT = 500

export function nextOffset(currentLength: number, pageSize = LIST_PAGE_SIZE) {
  return currentLength
}
