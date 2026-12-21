/**
 * 원스텝 코치 추천 러닝 장비 (/gear)
 *
 * 제휴 링크가 발급되면 각 항목의 `coupangUrl`에만 링크를 넣으면
 * 페이지의 버튼이 자동으로 구매 링크로 바뀌고 하단 공정위 고지가 표시됩니다.
 * (그 전까지는 `coupangUrl: null` → '제휴 링크 준비 중' 상태로 노출)
 */

export interface GearItem {
  id: string
  code: string
  /** 영문 카테고리 라벨 (상단 작은 글씨) */
  category: string
  /** 한글 카테고리명 */
  categoryKo: string
  /** 카드 대표 한 줄 (담백한 톤) */
  headline: string
  /** 코치가 권하는 이유 */
  reasons: string[]
  /** 추천 대상 */
  forWho: string[]
  /** 코치 한 줄 팁 */
  coachTip: string
  /** 참고 가격대 (시즌·브랜드에 따라 달라짐) */
  priceRange: string
  /** 쿠팡 파트너스 단축 링크. 발급 전에는 null */
  coupangUrl: string | null
  /** 쿠팡에서 검색할 때 참고용 키워드 (파트너스 링크 생성용 메모) */
  searchKeyword: string
  /** 시즌·강조 배지 (선택) */
  badge?: string
}

export const GEAR_UPDATED_AT = '2026-12-21'

/** 공정위 추천·보증 등에 관한 표시·광고 심사지침에 따른 대가관계 고지 */
export const GEAR_AFFILIATE_DISCLOSURE =
  '이 페이지는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받을 수 있습니다.'

/** 아직 제휴 링크가 하나도 연결되지 않았을 때 고지 영역에 남기는 안내 */
export const GEAR_AFFILIATE_DISCLOSURE_PENDING =
  '아직 연결된 제휴 링크가 없어 수수료를 받지 않습니다. 제휴 링크가 연결되면 이 위치에 쿠팡 파트너스 활동 고지 문구가 표시됩니다.'

export const GEAR_ITEMS: readonly GearItem[] = [
  {
    id: 'running-socks',
    code: '01',
    category: 'RUNNING SOCKS',
    categoryKo: '러닝 전용 양말',
    headline: '발이 미끄러지면, 자세도 같이 무너집니다.',
    reasons: [
      '땀을 많이 흘려도 발이 양말 안에서 헤엄치지 않게 잡아 줍니다. 발이 미끄러지면 착지가 흔들리고 다리에 힘이 더 들어갑니다.',
      '면 양말보다 땀을 빨리 밀어내는 소재가 물집과 무좀을 줄이는 데 낫습니다. 두께는 발가락 사이가 갈리지 않을 정도가 좋습니다.',
      '10km를 넘기면 같은 신발이라도 양말에 따라 발바닥 피로가 다르게 느껴집니다.',
    ],
    forWho: ['5km 이상 꾸준히 달리는 분', '물집이 자주 생기는 분', '러닝화만큼 양말 관리가 필요한 분'],
    coachTip:
      '신발보다 먼저 바꿔야 할 게 양말인 경우가 많습니다. 발목을 덮는 크루·쿼터 길이로, 끼임 없이 딱 맞는 사이즈를 고르세요.',
    priceRange: '1켤레 8천 원~2만 원대',
    coupangUrl: null,
    searchKeyword: '러닝 양말 스포츠 발목 쿠션',
  },
  {
    id: 'energy-gel',
    code: '02',
    category: 'ENERGY GEL',
    categoryKo: '에너지젤',
    headline: '45분이 넘어가면, 보급이 기록을 지킵니다.',
    reasons: [
      '하프·풀코스에서는 45~60분 뒤부터 몸에 저장된 에너지가 눈에 띄게 줄어듭니다. 젤 한 포가 후반 페이스를 버티는 데 큰 차이를 만듭니다.',
      '탄수화물 20~25g 기준으로 고르면 보급 계산이 쉽습니다. 물 없이 먹을 수 있는 제형인지도 함께 보세요.',
      '제품마다 단맛과 위에 남는 느낌이 달라서, 대회 전에 미리 먹어 보고 소화가 편한 하나를 정해 두는 게 중요합니다.',
    ],
    forWho: ['하프·풀코스를 준비 중인 분', '장거리 훈련 후반에 힘이 빠지는 분', '대회 보급 루틴을 연습하려는 분'],
    coachTip:
      '처음에는 45~50분 거리에서 1포만 먹어 보고 배가 편한 제품을 하나로 정해 두세요. 대회 당일 처음 보는 젤은 먹지 않는 게 안전합니다.',
    priceRange: '1포 2천 원~4천 원대',
    coupangUrl: null,
    searchKeyword: '러닝 에너지젤 탄수화물 젤',
  },
  {
    id: 'eva-foam-roller',
    code: '03',
    category: 'EVA FOAM ROLLER',
    categoryKo: '민자형 EVA 폼롤러',
    headline: '돌기가 있는 것보다, 매일 굴릴 수 있는 게 낫습니다.',
    reasons: [
      '돌기가 없는 민자형 EVA 폼롤러는 압력이 고르게 퍼져 아프지 않고, 매일 같은 강도로 굴리기 좋습니다.',
      '허벅지·종아리·엉덩이를 5~10분 편하게 풀어 주는 용도에 맞습니다. 너무 단단한 롤러는 오히려 사용을 멀리하게 됩니다.',
      '가볍고 적당히 탄탄해서 집에서 운동 전후로 부담 없이 꺼내 쓰게 됩니다.',
    ],
    forWho: ['운동 다음 날 허벅지·종아리가 뻣뻣한 분', '폼롤러를 처음 쓰는 분', '매일 짧은 회복 루틴을 만들고 싶은 분'],
    coachTip:
      '아픈 곳 위에 오래 멈추지 말고 한 부위 30~60초씩 천천히 굴리세요. 운동 직후보다 저녁에 5분만 해도 다음 날 다리가 가볍습니다.',
    priceRange: '1만 원대~2만 원대',
    coupangUrl: null,
    searchKeyword: 'EVA 민자 폼롤러 60cm',
  },
  {
    id: 'running-belt',
    code: '04',
    category: 'RUNNING BELT · ARMBAND',
    categoryKo: '러닝 벨트·암밴드',
    headline: '손에 아무것도 들지 않아야, 팔이 먼저 편해집니다.',
    reasons: [
      '휴대폰을 손에 쥐고 뛰면 팔과 어깨가 비대칭으로 움직여 자세가 무너집니다. 허리 벨트나 암밴드로 무게를 몸통에 맡기세요.',
      '흔들림이 적은 허리 벨트는 10km 이상에서도 착용감이 좋고, 젤 몇 개와 차키를 함께 넣을 수 있어 장거리 훈련에 실용적입니다.',
      '암밴드는 휴대폰을 꺼내기 쉬워 짧은 러닝·음악을 들으며 뛸 때 편합니다.',
    ],
    forWho: ['휴대폰을 들고 뛰는 분', '장거리 훈련 중 젤을 챙겨야 하는 분', '흔들리지 않는 허리 벨트를 찾는 분'],
    coachTip:
      '처음에는 허리 벨트가 가장 무난합니다. 휴대폰 크기에 맞춰 주머니를 고르고, 착용 후 제자리 뛰기로 흔들림부터 확인하세요.',
    priceRange: '1만 원대~3만 원대',
    coupangUrl: null,
    searchKeyword: '러닝 벨트 허리 파우치 러닝',
  },
  {
    id: 'daily-running-shoes',
    code: '05',
    category: 'DAILY RUNNING SHOES',
    categoryKo: '입문~데일리 러닝화',
    headline: '첫 신발은 가장 빠른 신발이 아니라, 자주 신을 수 있는 신발입니다.',
    reasons: [
      '입문자에게 중요한 건 반발력보다 쿠션과 안정감입니다. 발목이 부드럽게 넘어가고 5~10km를 편하게 달릴 수 있으면 충분합니다.',
      '데일리 트레이너 한 켤레로 일상 조깅과 이지런의 대부분을 소화할 수 있어, 처음에는 이 한 켤레면 됩니다.',
      '카본 플레이트가 들어간 경기용 신발은 근력이 준비되지 않았을 때 부담이 될 수 있어 첫 신발로는 권하지 않습니다.',
    ],
    forWho: ['러닝을 처음 시작하는 분', '주 2~3회 5~10km 달리는 분', '신발 한 켤레로 일상 조깅까지 해결하려는 분'],
    coachTip:
      '발볼이 넓으면 한 사이즈 크게, 발가락 앞 여유는 엄지 하나 정도가 좋습니다. 대회용까지 한 번에 사지 말고 이 한 켤레부터 신어 보세요.',
    priceRange: '7만 원대~15만 원대',
    coupangUrl: null,
    searchKeyword: '데일리 러닝화 입문 쿠션 남녀공용',
  },
  {
    id: 'winter-accessories',
    code: '06',
    category: 'WINTER RUNNING',
    categoryKo: '겨울 러닝 장갑·귀도리',
    headline: '손끝과 귀가 시리면, 겨울 러닝은 길게 못 갑니다.',
    reasons: [
      '추운 날 손과 귀는 체감 온도를 가장 크게 떨어뜨리는 부위입니다. 얇은 장갑 하나만 껴도 같은 기온에서 10분은 더 뛸 수 있습니다.',
      '바람을 막는 얇은 장갑과 귀를 덮는 귀도리·헤드밴드 조합이 두꺼운 벙어리장갑보다 달리기 좋습니다.',
      '가격 부담이 적어 한두 개 챙겨 두고 번갈아 써도 좋습니다.',
    ],
    forWho: ['겨울 아침·밤에 달리는 분', '손과 귀가 유난히 찬 분', '동절기에도 러닝을 끊기지 않게 이어 가려는 분'],
    coachTip:
      '영하 5도 기준이라면 얇은 장갑이 먼저입니다. 뛰고 10분쯤 지나 손이 덥다 싶으면 벗어서 소매에 끼우거나 허리 벨트에 넣으세요.',
    priceRange: '5천 원대~2만 원대',
    coupangUrl: null,
    searchKeyword: '겨울 러닝 장갑 귀도리 넥워머',
    badge: '12월~2월',
  },
] as const

export function isGearItemLinked(item: GearItem): boolean {
  return Boolean(item.coupangUrl && item.coupangUrl.trim().length > 0)
}

export function hasAnyLinkedGearItem(
  items: readonly GearItem[] = GEAR_ITEMS,
): boolean {
  return items.some(isGearItemLinked)
}

/** 카드 안의 '고르는 기준' 3줄 */
export const GEAR_PRINCIPLES = [
  {
    code: '01',
    title: '현장에서 쓰는 것만',
    body: '센터 수업과 회원 지도에서 직접 쓰고, 부상 없이 오래 쓸 수 있다고 확인한 기준으로만 고릅니다.',
  },
  {
    code: '02',
    title: '비싼 것보다 꾸준한 것',
    body: '입문·데일리 기준입니다. 비싼 장비보다 매주 신고 쓰는 장비가 기록을 만듭니다.',
  },
  {
    code: '03',
    title: '링크보다 기준이 먼저',
    body: '제휴 링크가 붙지 않아도 추천 기준은 같습니다. 광고료를 받고 순위를 바꾸지 않습니다.',
  },
] as const
