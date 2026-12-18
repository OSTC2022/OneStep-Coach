import {
  PageHeaderSkeleton,
  StatCardsSkeleton,
} from '@/components/dashboard/page-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function RunningPortalLoading() {
  return (
    <div className="space-y-6 pt-12 lg:pt-0">
      <PageHeaderSkeleton />
      <StatCardsSkeleton count={3} />
      <Skeleton className="h-64 w-full rounded-lg bg-muted/50" />
    </div>
  )
}
