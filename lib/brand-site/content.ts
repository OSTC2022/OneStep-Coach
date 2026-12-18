/** PHASE 2 정적 콘텐츠 — 이후 CMS(PHASE 4)로 이전 예정. 미확인 가격·경력은 상담 문의로 표시. */

export const BRAND = {
  name: 'ONE STEP',
  fullName: 'ONE STEP TRAINING CENTER',
  positioning: 'ATHLETIC PERFORMANCE & RUNNING SPECIALIST',
  messageKo: '잘 뛰기 위해, 오늘도 한 걸음씩.',
  sloganEn: 'BUILT TO RUN. TRAINED TO GROW.',
  supporting: [
    'EVERY STEP MATTERS.',
    'TRAIN WITH PURPOSE.',
    'YOUR NEXT STEP STARTS HERE.',
    'BETTER THAN YESTERDAY.',
  ],
  instagram: 'https://www.instagram.com/onesteptc/',
  loginHref: '/auth/login',
} as const

export const FUNNEL_LINKS = [
  { href: '/pace', label: '내 훈련 페이스 측정' },
  { href: '/apply', label: '마라톤반 · 체험 신청' },
  { href: '/shop', label: '원스텝 굿즈샵' },
] as const

export const NAV_ITEMS = [
  { href: '#about', label: 'ABOUT', labelKo: '소개' },
  { href: '#programs', label: 'PROGRAMS', labelKo: '프로그램' },
  { href: '#coaches', label: 'COACHES', labelKo: '코치' },
  { href: '#facility', label: 'FACILITY', labelKo: '시설' },
  { href: '#membership', label: 'MEMBERSHIP', labelKo: '이용권' },
  { href: '/shop', label: 'SHOP', labelKo: '굿즈' },
  { href: '#contact', label: 'CONTACT', labelKo: '상담' },
] as const

export const PAIN_POINTS = [
  '열심히 운동하지만 기록이 줄어들지 않아요.',
  '어떻게 훈련해야 하는지 모르겠어요.',
  '아이의 운동 잠재력을 키워주고 싶어요.',
  '혼자 운동하면 꾸준히 하기 어려워요.',
  '체력과 체중을 함께 관리하고 싶어요.',
  '나에게 맞는 운동 강도를 알고 싶어요.',
] as const

export const METHOD_STEPS = [
  {
    step: '01',
    title: 'ASSESS',
    body: '현재 운동 수준 및 목표 확인.',
    image: '/brand/method-assess.jpg?v=coach1',
  },
  {
    step: '02',
    title: 'PLAN',
    body: '개인의 운동 능력과 목표에 따른 훈련 설계.',
    image: '/brand/method-plan.jpg?v=coach1',
  },
  {
    step: '03',
    title: 'TRAIN',
    body: '러닝, 스피드, 지구력, 근력 및 움직임 훈련.',
    image: '/brand/method-train.jpg?v=mini-hurdle6',
  },
  {
    step: '04',
    title: 'EVOLVE',
    body: '훈련 기록과 변화 확인을 통한 다음 목표 설정.',
    image: '/brand/method-evolve.jpg?v=coach1',
  },
] as const

export const PROGRAMS = [
  {
    id: 'youth',
    code: '01',
    name: 'YOUTH ATHLETICS',
    nameKo: '유소년 전문 트레이닝 (스피드,피지컬)',
    status: 'open' as const,
    summary: '성장기 어린이와 청소년을 위한 기초 운동 능력 개발.',
    points: ['스피드', '순발력', '민첩성', '협응력', '기초 체력', '올바른 움직임'],
    image: '/brand/youth.jpg?v=2',
    href: '/?program=youth#contact',
  },
  {
    id: 'elite',
    code: '02',
    name: 'ELITE ATHLETICS',
    nameKo: '전문 육상 선수반',
    status: 'open' as const,
    summary:
      '육상 선수들의 경기력 향상과 기록 단축을 위한 전문 트레이닝.',
    points: [
      '단거리',
      '중장거리',
      '스피드 및 지구력',
      '전문 보강운동',
      '경기 준비',
      '육상 선수로의 진로 연결',
    ],
    image: '/brand/elite.jpg?v=3',
    href: '/?program=elite#contact',
  },
  {
    id: 'running',
    code: '03',
    name: 'RUNNING LAB',
    nameKo: '성인 러닝 클래스',
    status: 'open' as const,
    summary:
      '처음 달리는 사람부터 마라톤 기록 향상을 목표로 하는 러너까지.',
    points: [
      '러닝 입문',
      '자세 및 움직임 지도',
      '인터벌 트레이닝',
      '지구력 향상',
      '기록 향상',
      '대회 준비',
    ],
    image: '/brand/running.jpg?v=1',
    href: '/?program=running#contact',
  },
  {
    id: 'body',
    code: '04',
    name: 'BODY PROJECT',
    nameKo: '체력·다이어트 클래스',
    status: 'open' as const,
    summary:
      '육상 트레이닝의 원리를 활용해 러닝과 전신 운동을 결합한 집중형 프로그램.',
    points: [
      '체력 수준별 트레이닝',
      '전신 근력 운동',
      '인터벌 운동',
      '체성분 변화 관리',
      '건강한 운동 습관 형성',
    ],
    image: '/brand/body.jpg?v=1',
    href: '/?program=body#contact',
  },
] as const

export const TECH_LIVE = [
  '개인 운동 기록',
  '훈련 및 출석 캘린더',
  '러닝 마일리지',
  '개인 최고 기록',
  '회원 랭킹',
  '운동 챌린지',
  '개인 성장 과정 관리',
  '대회 일정 공유',
  '명예의 전당 운영',
] as const

/** 동의된 성장 사례가 없으면 섹션 비표시 — PHASE 2는 비움 */
export const PERFORMANCE_STORIES: Array<{
  name: string
  sport: string
  period: string
  before: string
  after: string
  process: string
  coachNote: string
  image?: string
}> = []

export const COACHES = [
  {
    name: '이교직',
    role: '전문 육상 트레이너',
    programs: '유소년 · 육상 · 러닝',
    career:
      '한양대 체육학과 · 27년 이상 전문육상선수 · 육상 국가대표',
    philosophy: '경험이 만든 전문성. 전문성이 만드는 성장.',
    image: '/brand/coach-lee-far.jpg?v=revert1',
    imagePosition: 'center top',
    imageZoom: 1,
    education: ['서울 한양대학교 체육학과 졸업'],
    careerItems: [
      '27년 이상 전문육상선수 활동',
      '개인종목 역대 9위 · 남자대학부 한국 역대 10걸',
      '해외 고지대 트레이닝 다수 경험',
      '국내 전국대회 150회·국제대회 30회 이상 경기 출전',
      '전문스포츠지도사 2급 · 운동처방사 1급',
    ],
    affiliation: [
      '경찰대학 무궁화 체육단',
      '구미시청·제주시청·영동군청·화성시체육회 육상팀',
    ],
    activities: [
      '원스텝 트레이닝 센터 원장',
      '육상 국가대표 선수',
      '구미시청 육상팀 플레이 코치',
    ],
    placeholder: false,
  },
  {
    name: '장지용',
    role: '전문 육상 트레이너',
    programs: '유소년 · 육상 · 러닝',
    career:
      '조선대 체육학과 · 전국체전 4×400mR 다수 우승 · 400mH 전국대회 입상',
    philosophy: '경험이 만든 전문성. 전문성이 만드는 성장.',
    image: '/brand/coach-jang-match.jpg?v=match4',
    imagePosition: 'center top',
    imageZoom: 1,
    education: ['조선대학교 체육학과 졸업'],
    careerItems: [
      '24년 이상 전문육상선수 활동',
      '전국체전 4×400mR 다수 우승\n(대회기록 · 한국기록 달성)',
      '400mH 전국대회 입상 · 전국육상선수권 입상',
      '전문스포츠지도사 2급 · 운동처방사 1급',
    ],
    affiliation: [
      '광주광역시 육상팀(10년 이상)',
    ],
    activities: [
      '원스텝 육상 전문 트레이너',
      '전국체전 메달리스트 · 육상·유소년·러닝 지도',
    ],
    placeholder: false,
  },
] as const

export const FACILITY_FEATURES = [
  { label: '80평대 트레이닝 공간', image: '/brand/facility.jpg?v=1' },
  { label: '25m 실내 스프린트 존', image: '/brand/facility-sprint.jpg?v=1' },
  { label: '러닝 훈련 공간', image: '/brand/facility-run.jpg?v=1' },
  { label: '근력 및 보강운동 공간', image: '/brand/facility-strength.jpg?v=1' },
] as const

export const MEMBERSHIP_TIERS = [
  {
    name: '유소년 전문 트레이닝(스피드,피지컬)',
    blurb: '경기력 향상을 위한 전문 트레이닝',
    detail: '수업 시간·가격·정원은 상담 시 안내',
    programId: 'youth' as const,
  },
  {
    name: '육상 선수반 & 취미반',
    blurb: '전문 육상선수 육성 프로그램',
    detail: '수업 시간·가격·정원은 상담 시 안내',
    programId: 'elite' as const,
  },
  {
    name: '체험 수업',
    blurb: '원스텝 훈련을 직접 경험해 보세요',
    detail: '아래 체험 신청으로 예약',
    programId: null,
  },
  {
    name: '성인 러닝 클래스',
    blurb: '입문자부터 최상위권 마스터 트레이닝',
    detail: '수업 시간·가격·정원은 상담 시 안내',
    programId: 'running' as const,
  },
  {
    name: '체력 · 다이어트 클래스',
    blurb: '체력 · 다이어트 집중 프로그램',
    detail: '상담 문의',
    programId: 'body' as const,
  },
] as const

export const FAQ_ITEMS = [
  {
    q: '운동 경험이 없어도 참여할 수 있나요?',
    a: '네. 수준에 맞춰 훈련 강도를 조절합니다. 입문 러닝·유소년·체력 클래스 모두 초보 참여가 가능합니다.',
  },
  {
    q: '초등학생도 수업을 받을 수 있나요?',
    a: '유소년 전문 트레이닝에서 성장기 어린이·청소년을 지도합니다. 나이·수준에 맞는 반은 상담으로 안내합니다.',
  },
  {
    q: '체험 수업은 어떻게 신청하나요?',
    a: '페이지 하단에서 체험 신청서를 작성한 뒤 카카오톡으로 보내 주시면 됩니다.',
  },
  {
    q: '러닝 대회를 준비할 수 있나요?',
    a: '네. 자세·인터벌·지구력·대회 준비까지 목표에 맞게 설계합니다.',
  },
  {
    q: '체력·다이어트 클래스가 있나요?',
    a: '네. 혼자 다이어트가 어렵고 체력 향상을 원하시면 상담 신청으로 남겨 주세요.',
  },
  {
    q: '수업 정원은 어떻게 되나요?',
    a: '프로그램·시간대별로 다릅니다. 정확한 정원은 상담 시 안내합니다.',
  },
  {
    q: '기존 회원은 웹앱을 어떻게 이용하나요?',
    a: '우측 상단 또는 하단의 회원 로그인으로 ONE STEP COACH 앱에 가입 신청하시고 승인 후 접속할 수 있습니다.',
  },
] as const

export const CENTER_INFO = {
  address: '경기도 오산시 오산로 393 원스텝 트레이닝 센터 3층',
  phone: '031-375-6163',
  /** 채널 URL/ID — NEXT_PUBLIC_BRAND_KAKAO_CHANNEL 이 있으면 그쪽이 우선 */
  kakao: '_xjLfeX' as string | null,
  hours: '평일 11시 ~ 20시 · 주말 09시 ~ 18시',
}
