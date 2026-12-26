import { Suspense, type ReactNode } from "react";
import type { PublishedConvexEvent } from "../../lib/convexEvents";
import Calendar from "./Calendar.jsx";
import FirestoreEventList from "./FirestoreEventList.jsx";

interface Props {
  events: PublishedConvexEvent[];
  publicCalendarId: string;
  children: ReactNode;
}

export default function EventsGrid({
  events,
  publicCalendarId,
  children,
}: Props) {
  return (
    <div className="grid grid-cols-1 gap-y-16 lg:grid-cols-12 lg:gap-x-12 lg:gap-y-0 xl:gap-x-20">
      <div className="lg:col-span-4">
        <section
          className="lg:sticky lg:top-20"
          aria-labelledby="upcoming-heading"
        >
          {children}
          <div className="mt-8">
            {/* Local dates can differ from SSR. Keep hydration recovery scoped to each view. */}
            <Suspense fallback={null}>
              <FirestoreEventList events={events} />
            </Suspense>
          </div>
        </section>
      </div>
      <div className="lg:col-span-8">
        <Suspense fallback={null}>
          <Calendar events={events} publicCalendarId={publicCalendarId} />
        </Suspense>
      </div>
    </div>
  );
}
