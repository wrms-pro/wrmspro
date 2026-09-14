import { Skeleton } from "@/components/ui/skeleton";

/**
 * The fallback for every authenticated segment without a loading.tsx of its
 * own -- sixty-odd routes. It used to be the dashboard's skeleton (four stat
 * tiles and four tall cards), so navigating to the calendar, a report or the
 * audit log first drew a dashboard and then replaced it with something of a
 * completely different shape. This is the neutral form most pages share: a
 * header row, a toolbar, and a list.
 */
export default function SectionLoading() {
  return (
    <div className="flex flex-1 flex-col" aria-busy="true" aria-live="polite">
      <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 bg-background px-4">
        <Skeleton className="h-6 w-6" />
        <Skeleton className="h-4 w-24" />
      </header>
      <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-28 rounded-md" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-64 max-w-full rounded-md" />
          <Skeleton className="h-9 w-24 rounded-md" />
        </div>
        <div className="space-y-2 rounded-lg border p-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-md" />
          ))}
        </div>
      </div>
    </div>
  );
}
