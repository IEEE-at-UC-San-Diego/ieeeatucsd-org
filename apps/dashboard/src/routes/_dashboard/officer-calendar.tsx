import { api } from "@convex/_generated/api";
import { eventRequestLabel } from "@convex/eventRequestTransition";
import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, Loader2, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
	DashboardPage,
	PageHeader,
} from "@/components/dashboard/DashboardPage";
import { EventCalendar } from "@/components/manage-events/calendar/EventCalendar";
import { InternalEventModal } from "@/components/manage-events/modals/InternalEventModal";
import { OfficerCalendarEventModal } from "@/components/manage-events/modals/OfficerCalendarEventModal";
import type {
	EventRequest,
	EventStatus,
} from "@/components/manage-events/types";
import {
	getWeekLabelForDate,
	loadWeekLabelSettings,
	saveWeekLabelSettings,
	type WeekLabelSettings,
} from "@/components/manage-events/utils/weekLabels";
import { MOBILE_TAB_BAR_OFFSET, useMobileShell } from "@/components/mobile";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuthedMutation, useAuthedQuery } from "@/hooks/useAuthedConvex";
import { usePermissions } from "@/hooks/usePermissions";
import { buildGoogleCalendarSubscribeUrl } from "@/lib/calendarLinks";
import { prefetchAuthedQuery } from "@/lib/prefetch/prefetch";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_dashboard/officer-calendar")({
	loader: (ctx) =>
		prefetchAuthedQuery(api.events.listForOfficerCalendar, undefined, ctx),
	component: OfficerCalendarPage,
});

type InternalEventType =
	| "meeting"
	| "tabling"
	| "workshop"
	| "social"
	| "outreach"
	| "other";

interface InternalEvent {
	_id: string;
	_creationTime: number;
	name: string;
	description?: string;
	location: string;
	startDate: number;
	endDate: number;
	eventType: InternalEventType;
	createdBy: string;
	createdAt: number;
	updatedAt?: number;
	updatedBy?: string;
}

const internalEventTypeToStatus: Record<InternalEventType, EventStatus> = {
	meeting: "approved",
	tabling: "approved",
	workshop: "approved",
	social: "approved",
	outreach: "approved",
	other: "approved",
};

function OfficerCalendarPage() {
	const isMobile = useIsMobile();
	const { setHideTabBar } = useMobileShell();
	const { logtoId, hasOfficerAccess } = usePermissions();

	const eventsData = useAuthedQuery(
		api.events.listForOfficerCalendar,
		logtoId ? { logtoId } : "skip",
	);

	const internalEvents = useAuthedQuery(
		api.internalEvents.list,
		logtoId ? { logtoId } : "skip",
	);

	const createInternalEvent = useAuthedMutation(api.internalEvents.create);
	const updateInternalEvent = useAuthedMutation(api.internalEvents.update);
	const deleteInternalEvent = useAuthedMutation(api.internalEvents.remove);

	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingEvent, setEditingEvent] = useState<InternalEvent | null>(null);
	const [selectedCalendarEvent, setSelectedCalendarEvent] =
		useState<EventRequest | null>(null);
	const [selectedDate, setSelectedDate] = useState<Date | null>(null);

	useEffect(() => {
		setHideTabBar(isModalOpen || !!selectedCalendarEvent);
		return () => setHideTabBar(false);
	}, [isModalOpen, selectedCalendarEvent, setHideTabBar]);

	const convexWeekLabelSettings = useAuthedQuery(
		api.weekLabelSettings.get,
		logtoId ? { logtoId } : "skip",
	);

	const weekLabelSettings = useMemo<WeekLabelSettings>(() => {
		if (!convexWeekLabelSettings) {
			return loadWeekLabelSettings();
		}
		saveWeekLabelSettings(convexWeekLabelSettings);
		return convexWeekLabelSettings;
	}, [convexWeekLabelSettings]);

	const calendarEvents = useMemo(() => {
		const events: EventRequest[] = [];

		// EventCalendar expects a full EventRequest, including unused management fields.
		const defaults = {
			eventCode: "",
			pointsToReward: 0,
			hasFood: false,
			needsFlyers: false,
			needsGraphics: false,
			needsASFunding: false,
			estimatedAttendance: 0,
			files: [],
			invoices: [],
		};

		for (const event of eventsData?.events ?? []) {
			events.push({
				...defaults,
				...event,
				eventName: event.eventName || "Untitled",
				eventDescription: event.eventDescription || "",
				eventType: event.eventType ?? "other",
				location: event.location || "TBD",
				status: eventRequestLabel(event.status, true),
				createdBy: "",
			});
		}

		if (internalEvents) {
			for (const event of internalEvents) {
				events.push({
					_id: event._id,
					_creationTime: event._creationTime,
					eventName: event.name,
					eventDescription: event.description || "",
					eventType: event.eventType as any,
					department: "internal" as any,
					location: event.location,
					startDate: event.startDate,
					endDate: event.endDate,
					...defaults,
					status: internalEventTypeToStatus[event.eventType] || "approved",
					createdBy: event.createdBy,
					privateGoogleEventId: (event as any).privateGoogleEventId ?? null,
					privateGoogleEventUrl: (event as any).privateGoogleEventUrl ?? null,
					privateGoogleCalendarId:
						(event as any).privateGoogleCalendarId ?? null,
					privateGoogleCalendarSubscribeUrl:
						(event as any).privateGoogleCalendarSubscribeUrl ?? null,
					privateGoogleCalendarIcsUrl:
						(event as any).privateGoogleCalendarIcsUrl ?? null,
				});
			}
		}

		return events.sort((a, b) => a.startDate - b.startDate);
	}, [eventsData, internalEvents]);

	const handleSubmit = async (data: {
		name: string;
		description?: string;
		location: string;
		startDate: number;
		endDate: number;
		eventType: InternalEventType;
	}) => {
		if (!logtoId) return;

		if (editingEvent) {
			await updateInternalEvent({
				logtoId,
				id: editingEvent._id as any,
				...data,
			});
			toast.success("Event updated successfully");
		} else {
			await createInternalEvent({
				logtoId,
				authToken: "",
				...data,
			});
			toast.success("Event created successfully");
		}
		setEditingEvent(null);
	};

	const handleDelete = async (event: InternalEvent) => {
		if (!logtoId) return;
		await deleteInternalEvent({
			logtoId,
			id: event._id as any,
		});
		toast.success("Event deleted successfully");
		setEditingEvent(null);
	};

	const openCreateModal = (date?: Date | unknown) => {
		setEditingEvent(null);
		setSelectedDate(date instanceof Date ? date : null);
		setIsModalOpen(true);
	};

	const openEditModal = (event: InternalEvent) => {
		setEditingEvent(event);
		setSelectedDate(null);
		setIsModalOpen(true);
	};

	const handleEventClick = (event: EventRequest) => {
		setSelectedCalendarEvent(event);
	};

	const handleCloseModal = () => {
		setIsModalOpen(false);
		setEditingEvent(null);
		setSelectedDate(null);
	};

	const officerCalendarId =
		eventsData?.privateGoogleCalendarId ??
		internalEvents?.[0]?.privateGoogleCalendarId ??
		null;

	const isLoading = eventsData === undefined || internalEvents === undefined;

	if (!hasOfficerAccess) {
		return (
			<div className="flex items-center justify-center h-full">
				<p className="text-muted-foreground">
					You don’t have access to this page. Ask an administrator for officer
					access.
				</p>
			</div>
		);
	}

	return (
		<DashboardPage
			variant="list"
			className={cn(MOBILE_TAB_BAR_OFFSET, "md:pb-6")}
		>
			<PageHeader
				hideTitleOnMobile
				title="Officer Calendar"
				description="View published events and manage internal officer events."
				actions={
					isMobile ? undefined : (
						<>
							{officerCalendarId && (
								<Button variant="outline" asChild>
									<a
										href={buildGoogleCalendarSubscribeUrl(officerCalendarId)}
										target="_blank"
										rel="noopener noreferrer"
									>
										<ExternalLink className="h-4 w-4 mr-2" />
										Subscribe Officer Calendar
									</a>
								</Button>
							)}
							<Button onClick={() => openCreateModal()}>
								<Plus className="h-4 w-4 mr-2" />
								Add Internal Event
							</Button>
						</>
					)
				}
			/>

			{isLoading ? (
				<output
					aria-live="polite"
					className="flex items-center justify-center h-64"
				>
					<Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
					<span className="sr-only">Loading calendar…</span>
				</output>
			) : (
				<EventCalendar
					events={calendarEvents}
					onDateClick={(date) => openCreateModal(date)}
					onEventClick={handleEventClick}
					todayHighlightMode="background"
					getDayLabel={(date) => getWeekLabelForDate(date, weekLabelSettings)}
				/>
			)}

			{isMobile && (
				<Button
					onClick={() => openCreateModal()}
					aria-label="Add Internal Event"
					className="fixed right-4 z-30 h-12 gap-2 rounded-full px-5 shadow-modal active:scale-[0.97]"
					style={{
						bottom: "calc(3.5rem + env(safe-area-inset-bottom) + 0.75rem)",
					}}
				>
					<Plus className="h-5 w-5" />
					Add Event
				</Button>
			)}

			<InternalEventModal
				isOpen={isModalOpen}
				onClose={handleCloseModal}
				onSubmit={handleSubmit}
				onDelete={handleDelete}
				editingEvent={editingEvent}
				initialDate={selectedDate}
			/>

			<OfficerCalendarEventModal
				isOpen={!!selectedCalendarEvent}
				onClose={() => setSelectedCalendarEvent(null)}
				event={selectedCalendarEvent}
				isInternalEvent={selectedCalendarEvent?.department === "internal"}
				onEditInternalEvent={() => {
					if (!selectedCalendarEvent || !internalEvents) return;
					const internalEvent = internalEvents.find(
						(candidate) => candidate._id === selectedCalendarEvent._id,
					);
					if (!internalEvent) return;
					setSelectedCalendarEvent(null);
					openEditModal(internalEvent);
				}}
				calendarId={officerCalendarId}
				calendarLabel="Officer Calendar"
			/>
		</DashboardPage>
	);
}
