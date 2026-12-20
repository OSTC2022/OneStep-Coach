export function formatSessionTransactionReason(reason: string): string {
  switch (reason) {
    case 'lesson_complete':
      return '서명 완료 자동 차감'
    case 'lesson_complete_cancel':
      return '서명 차감 복구'
    case 'lesson_check_in':
      return '이전 출석 차감'
    case 'lesson_check_in_cancel':
      return '출석 차감 복구'
    case 'admin_manual_adjust':
      return '관리자 수동 수정'
    case 'package_purchase':
      return '수업권 등록'
    case 'overage_settlement':
      return '초과 사용 정산'
    case 'package_transfer':
      return '수업권 변경'
    default:
      return reason
  }
}
