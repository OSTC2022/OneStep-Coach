import { PageHeaderSkeleton } from '@/components/dashboard/page-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function NewMemberLoading() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 pt-12 lg:pt-0">
      <PageHeaderSkeleton />
      <div className="space-y-3 rounded-lg border border-border bg-card/40 p-4">
        <Skeleton className="h-10 w-full bg-muted/50" />
        <Skeleton className="h-10 w-full bg-muted/50" />
        <Skeleton className="h-10 w-2/3 bg-muted/50" />
        <Skeleton className="h-24 w-full bg-muted/50" />
      </div>
    </div>
  )
}
