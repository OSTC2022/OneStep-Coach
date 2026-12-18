export type TeamBattleStatus = 'upcoming' | 'active' | 'ended'
export type TeamBattleWinner = 'coach' | 'member' | 'draw' | null

export type TeamBattleSeason = {
  id: string
  title: string
  start_date: string
  end_date: string
  status: TeamBattleStatus
  coach_team_name: string
  member_team_name: string
  coach_target_km: number
  member_target_km: number
  pledge_text: string
  winner_team: TeamBattleWinner
  created_at: string
}

export type TeamBattleContributor = {
  memberId: string
  name: string
  distanceKm: number
  rank: number
}

export type TeamBattleSideSummary = {
  name: string
  distanceKm: number
  targetKm: number
  percent: number
  top: TeamBattleContributor[]
  all: TeamBattleContributor[]
}

export type TeamBattleBoard = {
  ready: boolean
  today: string
  season: TeamBattleSeason | null
  ddayLabel: string
  coach: TeamBattleSideSummary
  member: TeamBattleSideSummary
  leading: 'coach' | 'member' | 'draw' | null
  my: {
    side: 'coach' | 'member'
    distanceKm: number
    rank: number | null
  } | null
  history: {
    coachWins: number
    memberWins: number
    draws: number
    seasons: Array<
      TeamBattleSeason & {
        coachKm: number
        memberKm: number
        coachPercent: number
        memberPercent: number
      }
    >
  }
  coachMemberIds: string[]
}

export type TeamBattleSeasonInput = {
  id?: string
  title: string
  startDate: string
  endDate: string
  status: TeamBattleStatus
  coachTeamName: string
  memberTeamName: string
  coachTargetKm: number
  memberTargetKm: number
  pledgeText: string
}
