import { Skeleton } from '@/components/ui/basic';

export default function Loading() {
  return (
    <div className="space-y-6 pt-2" aria-busy>
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-4 md:grid-cols-3"><Skeleton className="h-40" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
      <Skeleton className="h-72" />
    </div>
  );
}
