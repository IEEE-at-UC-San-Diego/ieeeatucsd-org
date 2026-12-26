import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";

export interface PublishedConvexEvent {
  _id: string;
  eventName: string;
  eventDescription: string;
  location: string;
  startDate: number;
  endDate: number;
  publicGoogleEventId: string | null;
  publicGoogleEventUrl: string | null;
}

const calendarQuery = makeFunctionReference<
  "query",
  Record<string, never>,
  PublishedConvexEvent[]
>("events:listPublicCalendar");
const legacyQuery = makeFunctionReference<
  "query",
  Record<string, never>,
  PublishedConvexEvent[]
>("events:listPublished");

export async function fetchPublishedEventsFromConvex(): Promise<
  PublishedConvexEvent[]
> {
  const convexUrl =
    process.env.CONVEX_SELF_HOSTED_URL ||
    import.meta.env.CONVEX_SELF_HOSTED_URL;
  if (!convexUrl) {
    console.warn(
      "CONVEX_SELF_HOSTED_URL is not configured for website events.",
    );
    return [];
  }

  try {
    const client = new ConvexHttpClient(convexUrl);
    const events = await client.query(calendarQuery, {}).catch((error) => {
      // The website may roll out before Convex has the calendar query.
      if (
        error instanceof Error &&
        /Could not find (?:public )?function/.test(error.message) &&
        error.message.includes("events:listPublicCalendar")
      ) {
        return client.query(legacyQuery, {});
      }
      throw error;
    });
    if (!Array.isArray(events)) return [];

    // Keep the legacy response's extra fields out of the hydrated event props.
    return events
      .filter((event) => event && typeof event === "object")
      .map((event) => ({
        _id: event._id,
        eventName: event.eventName,
        eventDescription: event.eventDescription,
        location: event.location,
        startDate: event.startDate,
        endDate: event.endDate,
        publicGoogleEventId: event.publicGoogleEventId,
        publicGoogleEventUrl: event.publicGoogleEventUrl,
      }));
  } catch (error) {
    console.error("Failed to fetch published events from Convex:", error);
    return [];
  }
}
