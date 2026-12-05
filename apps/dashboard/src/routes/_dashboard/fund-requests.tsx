import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { canWithdrawFundRequest } from "@convex/fundRequestTransition";
import { createFileRoute } from "@tanstack/react-router";
import {
	AlertCircle,
	ArrowLeft,
	Briefcase,
	CheckCircle,
	Clock,
	Download,
	Edit,
	ExternalLink,
	Eye,
	FileText,
	History,
	Plus,
	Search,
	Tag,
	Trash2,
	XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { useConfirm } from "@/components/dashboard/ConfirmDialog";
import {
	DashboardPage,
	EmptyState,
	PageHeader,
} from "@/components/dashboard/DashboardPage";
import { BudgetLogModal } from "@/components/dashboard/fund-requests/BudgetLogModal";
import { BudgetTrackingCard } from "@/components/dashboard/fund-requests/BudgetTrackingCard";
import { FundRequestFormModal } from "@/components/dashboard/fund-requests/FundRequestFormModal";
import {
	MobileDataList,
	MobileDataListItem,
	useMobileShell,
} from "@/components/mobile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuth } from "@/hooks/useAuth";
import { useAuthedMutation, useAuthedQuery } from "@/hooks/useAuthedConvex";
import { usePermissions } from "@/hooks/usePermissions";
import { formatFileSize } from "@/lib/formatters";
import { prefetchAuthedQuery } from "@/lib/prefetch/prefetch";
import { cn } from "@/lib/utils";
import {
	CATEGORY_LABELS,
	DEPARTMENT_LABELS,
	type FundRequestCategory,
	type FundRequestDepartment,
	type FundRequestStatus,
	formatCurrency,
	formatDate,
	STATUS_COLORS,
	STATUS_LABELS,
} from "@/types/fund-requests";

const searchSchema = z.object({
	view: z.enum(["list", "form", "detail"]).catch("list"),
	id: z.string().optional().catch(undefined),
	q: z.string().catch(""),
	status: z
		.enum([
			"all",
			"draft",
			"submitted",
			"needs_info",
			"approved",
			"denied",
			"completed",
		])
		.catch("all"),
	page: z.number().int().min(1).catch(1),
});

type FundRequestsSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_dashboard/fund-requests")({
	validateSearch: searchSchema,
	loader: (ctx) =>
		prefetchAuthedQuery(api.fundRequests.listMine, undefined, ctx),
	component: FundRequestsPage,
});

const ITEMS_PER_PAGE = 6;

const statusColors: Record<string, string> = {
	draft: "bg-muted text-foreground",
	submitted: "bg-ds-blue-100 text-tone-info",
	needs_info: "bg-ds-amber-100 text-tone-warning",
	approved: "bg-ds-green-100 text-tone-success",
	denied: "bg-ds-red-100 text-tone-danger",
	completed: "bg-ds-blue-100 text-tone-purple",
};

const getStatusIcon = (status: FundRequestStatus) => {
	switch (status) {
		case "draft":
			return <FileText className="w-3.5 h-3.5" />;
		case "submitted":
			return <Clock className="w-3.5 h-3.5" />;
		case "needs_info":
			return <AlertCircle className="w-3.5 h-3.5" />;
		case "approved":
			return <CheckCircle className="w-3.5 h-3.5" />;
		case "denied":
			return <XCircle className="w-3.5 h-3.5" />;
		case "completed":
			return <CheckCircle className="w-3.5 h-3.5" />;
		default:
			return <FileText className="w-3.5 h-3.5" />;
	}
};

type FilterTab = FundRequestsSearch["status"];
type FundRequestRecord = Doc<"fundRequests">;

function FundRequestDetailPage({
	request,
	onBack,
	onEdit,
}: {
	request: FundRequestRecord;
	onBack: () => void;
	onEdit?: () => void;
}) {
	const canEdit = request.status === "draft" || request.status === "needs_info";
	const vendorLinks = request.vendorLinks || [];
	const attachments = request.attachments || [];
	const auditLogs = request.auditLogs || [];
	const showStickyEditBar = canEdit && !!onEdit;

	return (
		<div
			className={cn(
				"w-full max-w-[1600px] mx-auto space-y-6 p-4 sm:p-6",
				showStickyEditBar && "pb-24 sm:pb-6",
			)}
		>
			<div className="flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-start lg:justify-between">
				<div className="flex items-start gap-3 min-w-0">
					<Button
						variant="ghost"
						size="sm"
						onClick={onBack}
						className="mt-0.5 h-9 shrink-0"
					>
						<ArrowLeft className="h-4 w-4 mr-1" />
						Back
					</Button>
					<div className="min-w-0 space-y-2">
						<div className="flex flex-wrap items-center gap-2">
							<h1
								className="min-w-0 break-words text-2xl font-bold tracking-tight text-balance sm:text-3xl"
								title={request.title}
							>
								{request.title}
							</h1>
							<Badge
								className={`${STATUS_COLORS[request.status]} px-2 py-0.5`}
								variant="secondary"
							>
								<span className="flex items-center gap-1.5 text-xs font-medium">
									{getStatusIcon(request.status as FundRequestStatus)}
									{STATUS_LABELS[request.status]}
								</span>
							</Badge>
						</div>
						<p className="text-sm text-muted-foreground">
							Created on {formatDate(request.createdAt)}
						</p>
					</div>
				</div>
				<div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:justify-end">
					<div className="rounded-lg border bg-card px-4 py-2 sm:text-right">
						<p className="text-xs font-medium text-muted-foreground">Amount</p>
						<p className="text-xl font-bold text-tone-success tabular-nums">
							{formatCurrency(request.amount)}
						</p>
					</div>
					{showStickyEditBar && (
						<Button onClick={onEdit} className="hidden h-10 sm:inline-flex">
							<Edit className="w-4 h-4 mr-2" />
							{request.status === "needs_info"
								? "Respond & Resubmit"
								: "Edit Request"}
						</Button>
					)}
				</div>
			</div>

			{request.status === "needs_info" && request.infoRequestNotes && (
				<div className="rounded-md border border-ds-amber-100 bg-ds-amber-100 p-3 flex gap-3">
					<AlertCircle className="w-4 h-4 text-tone-warning flex-shrink-0 mt-0.5" />
					<div>
						<h2 className="font-semibold text-tone-warning text-sm mb-0.5">
							Information Requested
						</h2>
						<p className="text-xs text-tone-warning leading-relaxed">
							{request.infoRequestNotes}
						</p>
					</div>
				</div>
			)}

			{request.status === "denied" && request.reviewNotes && (
				<div className="rounded-md border border-ds-red-100 bg-ds-red-100 p-4 flex gap-3">
					<XCircle className="w-5 h-5 text-tone-danger flex-shrink-0 mt-0.5" />
					<div>
						<h2 className="font-semibold text-tone-danger text-sm mb-1">
							Request Denied
						</h2>
						<p className="text-sm text-tone-danger leading-relaxed">
							{request.reviewNotes}
						</p>
					</div>
				</div>
			)}

			{request.status === "approved" && (
				<div className="rounded-md border border-ds-green-100 bg-ds-green-100 p-4 flex gap-3">
					<CheckCircle className="w-5 h-5 text-tone-success flex-shrink-0 mt-0.5" />
					<div>
						<h2 className="font-semibold text-tone-success text-sm mb-1">
							Request Approved
						</h2>
						{request.reviewNotes && (
							<p className="text-sm text-tone-success leading-relaxed">
								{request.reviewNotes}
							</p>
						)}
					</div>
				</div>
			)}

			<div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6">
				<div className="space-y-6">
					<Card className="border-border/60">
						<CardContent className="p-5 space-y-3">
							<h2 className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
								<FileText className="w-3.5 h-3.5" /> Purpose
							</h2>
							<p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
								{request.purpose}
							</p>
						</CardContent>
					</Card>

					{request.infoResponseNotes && (
						<Card className="border-ds-amber-100/70 bg-ds-amber-100/50">
							<CardContent className="p-5 space-y-2">
								<h2 className="text-xs font-medium text-tone-warning">
									Response to Info Request
								</h2>
								<p className="text-sm leading-relaxed whitespace-pre-wrap">
									{request.infoResponseNotes}
								</p>
							</CardContent>
						</Card>
					)}

					<Card className="border-border/60">
						<CardContent className="p-5 space-y-3">
							<h2 className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
								<ExternalLink className="w-3.5 h-3.5" /> Links
							</h2>
							{vendorLinks.length > 0 ? (
								<div className="divide-y rounded-md border">
									{vendorLinks.map((link) => (
										<div
											key={link.id}
											className="flex items-center justify-between gap-3 p-3"
										>
											<div className="min-w-0">
												<p className="text-sm font-medium truncate">
													{link.itemName || "Untitled item"}
												</p>
												<p className="text-xs text-muted-foreground truncate">
													Qty {link.quantity || 1}
													{link.url ? ` · ${link.url}` : ""}
												</p>
											</div>
											{link.url && (
												<Button
													variant="ghost"
													size="icon"
													className="h-9 w-9 shrink-0"
													aria-label={`Open ${link.itemName || "vendor link"}`}
													asChild
												>
													<a
														href={link.url}
														target="_blank"
														rel="noopener noreferrer"
													>
														<ExternalLink className="w-4 h-4" />
													</a>
												</Button>
											)}
										</div>
									))}
								</div>
							) : (
								<p className="text-sm text-muted-foreground italic">
									No links provided.
								</p>
							)}
						</CardContent>
					</Card>

					{auditLogs.length > 0 && (
						<Card className="border-border/60">
							<CardContent className="p-5">
								<h2 className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mb-4">
									<History className="w-3.5 h-3.5" /> Activity History
								</h2>
								<div className="space-y-0 pl-2">
									{auditLogs.map((log) => (
										<div
											key={log.id}
											className="relative pl-5 pb-5 last:pb-0 border-l border-border/60 last:border-l-0"
										>
											<div
												aria-hidden="true"
												className="absolute top-0.5 left-0 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-background bg-muted-foreground/30 z-10 box-content"
											/>
											<p className="text-xs font-medium">
												<span className="capitalize">
													{log.action.replace(/_/g, " ")}
												</span>
												{log.performedByName && (
													<span className="text-muted-foreground font-normal">
														{" "}
														by {log.performedByName}
													</span>
												)}
											</p>
											<p className="text-[10px] text-muted-foreground">
												{formatDate(log.timestamp)}
											</p>
											{log.notes && (
												<p className="text-xs bg-muted/40 px-2 py-1 rounded inline-block mt-1">
													{log.notes}
												</p>
											)}
										</div>
									))}
								</div>
							</CardContent>
						</Card>
					)}
				</div>

				<div className="space-y-6">
					<Card className="border-border/60">
						<CardContent className="p-5 space-y-3">
							<h2 className="text-xs font-medium text-muted-foreground">
								Details
							</h2>
							<div className="space-y-3 text-sm">
								<div className="flex items-center justify-between gap-3">
									<span className="text-muted-foreground flex items-center gap-1.5">
										<Briefcase className="w-3.5 h-3.5" />
										Department
									</span>
									<span className="font-medium text-right">
										{request.department
											? DEPARTMENT_LABELS[
													request.department as keyof typeof DEPARTMENT_LABELS
												]
											: "N/A"}
									</span>
								</div>
								<div className="flex items-center justify-between gap-3">
									<span className="text-muted-foreground flex items-center gap-1.5">
										<Tag className="w-3.5 h-3.5" />
										Category
									</span>
									<span className="font-medium text-right">
										{CATEGORY_LABELS[
											request.category as keyof typeof CATEGORY_LABELS
										] || request.category}
									</span>
								</div>
								<div className="flex items-center justify-between gap-3">
									<span className="text-muted-foreground flex items-center gap-1.5">
										<Clock className="w-3.5 h-3.5" />
										Created
									</span>
									<span className="font-medium text-right">
										{formatDate(request.createdAt)}
									</span>
								</div>
							</div>
						</CardContent>
					</Card>

					<Card className="border-border/60">
						<CardContent className="p-5 space-y-3">
							<h2 className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
								<Download className="w-3.5 h-3.5" /> Attachments
							</h2>
							{attachments.length > 0 ? (
								<div className="space-y-2">
									{attachments.map((attachment) => (
										<div
											key={attachment.id}
											className="flex items-center justify-between gap-2 rounded-lg border bg-card p-2"
										>
											<div className="min-w-0">
												<p className="text-xs font-medium truncate">
													{attachment.name}
												</p>
												<p className="text-[10px] text-muted-foreground">
													{formatFileSize(attachment.size)}
												</p>
											</div>
											<div className="flex gap-1">
												<Button
													variant="ghost"
													size="icon"
													className="h-9 w-9"
													aria-label={`View ${attachment.name}`}
													asChild
												>
													<a
														href={attachment.url}
														target="_blank"
														rel="noopener noreferrer"
													>
														<Eye className="w-3.5 h-3.5" />
													</a>
												</Button>
												<Button
													variant="ghost"
													size="icon"
													className="h-9 w-9"
													aria-label={`Download ${attachment.name}`}
													asChild
												>
													<a href={attachment.url} download={attachment.name}>
														<Download className="w-3.5 h-3.5" />
													</a>
												</Button>
											</div>
										</div>
									))}
								</div>
							) : (
								<p className="text-sm text-muted-foreground italic">
									No attachments.
								</p>
							)}
						</CardContent>
					</Card>
				</div>
			</div>

			{showStickyEditBar && (
				<div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:hidden">
					<Button onClick={onEdit} className="h-11 w-full">
						<Edit className="w-4 h-4 mr-2" />
						{request.status === "needs_info"
							? "Respond & Resubmit"
							: "Edit Request"}
					</Button>
				</div>
			)}
		</div>
	);
}

function FundRequestsPage() {
	const isMobile = useIsMobile();
	const { setHideTabBar } = useMobileShell();
	const { logtoId } = useAuth();
	const { hasOfficerAccess } = usePermissions();
	const requests = useAuthedQuery(
		api.fundRequests.listMine,
		logtoId ? { logtoId } : "skip",
	);
	const deleteFundRequest = useAuthedMutation(api.fundRequests.deleteRequest);
	const confirm = useConfirm();

	const {
		view,
		id: selectedRequestId,
		q,
		status: selectedTab,
		page,
	} = Route.useSearch();
	const navigate = Route.useNavigate();
	const setSearchParams = (patch: Partial<FundRequestsSearch>) =>
		navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
	const setView = (
		nextView: FundRequestsSearch["view"],
		id?: FundRequestRecord["_id"],
	) => navigate({ search: (prev) => ({ ...prev, view: nextView, id }) });
	const [searchQuery, setSearchInput] = useState(q);
	const setSearchQuery = (value: string) => {
		setSearchInput(value);
		setSearchParams({ q: value, page: 1 });
	};
	const setSelectedTab = (status: FilterTab) =>
		setSearchParams({ status, page: 1 });
	const setPage = (nextPage: number) => setSearchParams({ page: nextPage });

	const selectedRequest = selectedRequestId
		? (requests?.find((r) => r._id === selectedRequestId) ?? null)
		: null;
	const isEditMode = view === "form" && !!selectedRequestId;
	const [isBudgetLogOpen, setIsBudgetLogOpen] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);

	useEffect(() => {
		setHideTabBar(view === "form" || view === "detail");
		return () => setHideTabBar(false);
	}, [view, setHideTabBar]);

	// Budget stats queries
	const budgetStatsEvents = useAuthedQuery(
		api.fundRequests.getBudgetStats,
		hasOfficerAccess && logtoId ? { logtoId, department: "events" } : "skip",
	);
	const budgetStatsProjects = useAuthedQuery(
		api.fundRequests.getBudgetStats,
		hasOfficerAccess && logtoId ? { logtoId, department: "projects" } : "skip",
	);
	const budgetStatsInternal = useAuthedQuery(
		api.fundRequests.getBudgetStats,
		hasOfficerAccess && logtoId ? { logtoId, department: "internal" } : "skip",
	);

	// Budget adjustments queries
	const adjustmentsEvents = useAuthedQuery(
		api.fundRequests.getBudgetAdjustments,
		hasOfficerAccess && logtoId ? { logtoId, department: "events" } : "skip",
	);
	const adjustmentsProjects = useAuthedQuery(
		api.fundRequests.getBudgetAdjustments,
		hasOfficerAccess && logtoId ? { logtoId, department: "projects" } : "skip",
	);
	const adjustmentsInternal = useAuthedQuery(
		api.fundRequests.getBudgetAdjustments,
		hasOfficerAccess && logtoId ? { logtoId, department: "internal" } : "skip",
	);

	// Fund requests by department for budget log
	const requestsEvents = useAuthedQuery(
		api.fundRequests.listByDepartment,
		hasOfficerAccess && logtoId && budgetStatsEvents?.startDate
			? {
					logtoId,
					department: "events",
					startDate: budgetStatsEvents.startDate,
				}
			: "skip",
	);
	const requestsProjects = useAuthedQuery(
		api.fundRequests.listByDepartment,
		hasOfficerAccess && logtoId && budgetStatsProjects?.startDate
			? {
					logtoId,
					department: "projects",
					startDate: budgetStatsProjects.startDate,
				}
			: "skip",
	);
	const requestsInternal = useAuthedQuery(
		api.fundRequests.listByDepartment,
		hasOfficerAccess && logtoId && budgetStatsInternal?.startDate
			? {
					logtoId,
					department: "internal",
					startDate: budgetStatsInternal.startDate,
				}
			: "skip",
	);

	// Budget log modal data
	const [selectedBudgetDepartment, setSelectedBudgetDepartment] =
		useState<FundRequestDepartment>("events");

	const selectedRequestFormData = useMemo(() => {
		if (!selectedRequest) return undefined;

		return {
			title: selectedRequest.title,
			purpose: selectedRequest.purpose,
			category: selectedRequest.category as FundRequestCategory,
			department: selectedRequest.department as FundRequestDepartment,
			amount: String(selectedRequest.amount),
			vendorLinks: selectedRequest.vendorLinks?.map((link) => ({
				id: link.id,
				url: link.url,
				itemName: link.itemName,
				quantity: link.quantity,
			})),
			_id: selectedRequest._id,
		};
	}, [selectedRequest]);

	const getFilteredRequests = () => {
		if (!requests) return [];

		let filtered = requests;

		// Filter by status tab
		if (selectedTab !== "all") {
			filtered = filtered.filter((r) => r.status === selectedTab);
		}

		// Filter by search query
		if (searchQuery.trim()) {
			const query = searchQuery.toLowerCase();
			filtered = filtered.filter(
				(r) =>
					r.title.toLowerCase().includes(query) ||
					r.purpose.toLowerCase().includes(query) ||
					CATEGORY_LABELS[r.category as keyof typeof CATEGORY_LABELS]
						?.toLowerCase()
						.includes(query),
			);
		}

		return filtered;
	};

	const filteredRequests = getFilteredRequests();
	const totalPages = Math.ceil(filteredRequests.length / ITEMS_PER_PAGE);
	const paginatedRequests = filteredRequests.slice(
		(page - 1) * ITEMS_PER_PAGE,
		page * ITEMS_PER_PAGE,
	);

	const getStats = () => {
		if (!requests)
			return {
				total: 0,
				draft: 0,
				submitted: 0,
				needsInfo: 0,
				approved: 0,
				denied: 0,
				completed: 0,
				totalAmount: 0,
			};
		return {
			total: requests.length,
			draft: requests.filter((r) => r.status === "draft").length,
			submitted: requests.filter((r) => r.status === "submitted").length,
			needsInfo: requests.filter((r) => r.status === "needs_info").length,
			approved: requests.filter((r) => r.status === "approved").length,
			denied: requests.filter((r) => r.status === "denied").length,
			completed: requests.filter((r) => r.status === "completed").length,
			totalAmount: requests
				.filter((r) => r.status === "approved" || r.status === "completed")
				.reduce((sum, r) => sum + r.amount, 0),
		};
	};

	const stats = getStats();

	const handleNewRequest = () => setView("form");

	const handleEditRequest = (request: FundRequestRecord) =>
		setView("form", request._id);

	const handleViewRequest = (request: FundRequestRecord) =>
		setView("detail", request._id);

	const handleDeleteRequest = async (request: FundRequestRecord) => {
		if (!logtoId) return;
		if (
			!(await confirm({
				title: "Withdraw Request?",
				description: `“${request.title}” will be withdrawn and permanently deleted. Officers will no longer see it. This can’t be undone.`,
				confirmLabel: "Withdraw Request",
				destructive: true,
			}))
		)
			return;
		setIsDeleting(true);
		try {
			await deleteFundRequest({ logtoId, id: request._id });
			toast.success("Fund request withdrawn");
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: "Failed to withdraw fund request. Please try again.";
			toast.error(message);
		} finally {
			setIsDeleting(false);
		}
	};

	const handleFormClose = () => setView("list");

	const handleFormSuccess = () => {
		handleFormClose();
		toast.success(
			isEditMode
				? "Fund request updated successfully"
				: "Fund request created successfully",
		);
	};

	const getBudgetRequestsForLog = (dept: FundRequestDepartment) => {
		switch (dept) {
			case "events":
				return requestsEvents || [];
			case "projects":
				return requestsProjects || [];
			case "internal":
				return requestsInternal || [];
			default:
				return [];
		}
	};

	const getBudgetAdjustmentsForLog = (dept: FundRequestDepartment) => {
		switch (dept) {
			case "events":
				return adjustmentsEvents || [];
			case "projects":
				return adjustmentsProjects || [];
			case "internal":
				return adjustmentsInternal || [];
			default:
				return [];
		}
	};
	const isTrueZeroState = requests?.length === 0;
	const budgetsConfigured = [
		budgetStatsEvents,
		budgetStatsProjects,
		budgetStatsInternal,
	].some((budget) => budget?.isConfigured);

	const isSelectedRequestPending = !!selectedRequestId && !requests;
	if ((view === "form" || view === "detail") && isSelectedRequestPending) {
		return (
			<output
				className="block w-full max-w-[1600px] mx-auto space-y-4 p-4 sm:p-6"
				aria-live="polite"
			>
				<span className="sr-only">Loading fund request…</span>
				<Skeleton className="h-10 w-1/3 rounded-md" />
				<Skeleton className="h-64 w-full rounded-md" />
			</output>
		);
	}

	if (view === "form" && (!selectedRequestId || selectedRequest)) {
		return (
			<div className="h-[calc(100dvh-3rem)] flex flex-col overflow-hidden">
				<div className="border-b px-4 py-4 sm:px-6 flex items-start gap-3 shrink-0">
					<Button
						variant="ghost"
						size="sm"
						onClick={handleFormClose}
						className="h-9 shrink-0"
					>
						<ArrowLeft className="h-4 w-4 mr-1" />
						Back
					</Button>
					<div className="min-w-0">
						<h1 className="text-xl font-bold tracking-tight text-balance sm:text-2xl">
							{isEditMode ? "Edit Fund Request" : "New Fund Request"}
						</h1>
						<p className="text-sm text-muted-foreground">
							Complete each step to submit a clear, review-ready request.
						</p>
					</div>
				</div>
				<div className="flex-1 min-h-0">
					<FundRequestFormModal
						isOpen
						onClose={handleFormClose}
						onSuccess={handleFormSuccess}
						initialData={selectedRequestFormData}
						isEditMode={isEditMode}
						showHeader={false}
						renderMode="page"
						logtoId={logtoId ?? undefined}
						editRequestId={selectedRequest?._id}
					/>
				</div>
			</div>
		);
	}

	if (view === "detail" && selectedRequest) {
		return (
			<FundRequestDetailPage
				request={selectedRequest}
				onBack={() => setView("list")}
				onEdit={
					selectedRequest.status === "draft" ||
					selectedRequest.status === "needs_info"
						? () => handleEditRequest(selectedRequest)
						: undefined
				}
			/>
		);
	}

	return (
		<>
			<DashboardPage width="wide">
				{/* Header */}
				<PageHeader
					title="Fund Requests"
					description="Request funding, track review status, and keep department budgets organized."
					actions={
						<Button onClick={handleNewRequest} className="w-full sm:w-auto">
							<Plus />
							New Request
						</Button>
					}
				/>

				{/* Budget Tracking Section */}
				{hasOfficerAccess &&
					budgetStatsEvents === undefined &&
					budgetStatsProjects === undefined &&
					budgetStatsInternal === undefined && (
						<div className="space-y-4">
							<h2 className="text-base font-semibold text-foreground">
								Department Budgets
							</h2>
							<div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
								{[0, 1, 2].map((i) => (
									<Skeleton key={i} className="h-40 w-full rounded-md" />
								))}
							</div>
						</div>
					)}
				{hasOfficerAccess && budgetsConfigured && (
					<div className="space-y-4">
						<h2 className="text-base font-semibold text-foreground">
							Department Budgets
						</h2>
						<div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
							{(
								["events", "projects", "internal"] as FundRequestDepartment[]
							).map((dept) => {
								const budgetStats =
									dept === "events"
										? budgetStatsEvents
										: dept === "projects"
											? budgetStatsProjects
											: budgetStatsInternal;

								return (
									<BudgetTrackingCard
										key={dept}
										department={dept}
										totalBudget={budgetStats?.totalBudget || 0}
										remainingBudget={budgetStats?.remainingBudget || 0}
										pendingBudget={budgetStats?.pendingBudget || 0}
										percentUsed={budgetStats?.percentUsed || 0}
										isConfigured={budgetStats?.isConfigured || false}
										onClick={() => {
											setSelectedBudgetDepartment(dept);
											setIsBudgetLogOpen(true);
										}}
									/>
								);
							})}
						</div>
					</div>
				)}
				{hasOfficerAccess &&
					!budgetsConfigured &&
					!(
						budgetStatsEvents === undefined &&
						budgetStatsProjects === undefined &&
						budgetStatsInternal === undefined
					) && (
						<div className="flex flex-col gap-3 rounded-md border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
							<div>
								<h2 className="font-medium text-balance">
									Department Budgets Aren’t Configured
								</h2>
								<p className="mt-1 text-sm text-muted-foreground">
									Events, Projects, and Internal Operations need starting
									budgets. Ask the Treasurer to configure them.
								</p>
							</div>
						</div>
					)}

				{/* Filters and Search */}
				{!isTrueZeroState && (
					<div className="sticky top-0 z-20 -mx-4 border-b border-border/60 bg-background/95 px-4 py-2 backdrop-blur-sm sm:-mx-6 sm:px-6">
						<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
							<Tabs
								value={selectedTab}
								onValueChange={(v) => setSelectedTab(v as FilterTab)}
								className="w-full min-w-0 lg:w-auto"
							>
								<div className="scrollbar-quiet -mx-1 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)]">
									<TabsList className="w-max">
										<TabsTrigger value="all" className="gap-2">
											<span>All Requests</span>
											<span className="text-xs tabular-nums text-muted-foreground">
												{stats.total}
											</span>
										</TabsTrigger>
										<TabsTrigger value="draft" className="gap-2">
											<span>Draft</span>
											{stats.draft > 0 && (
												<span className="text-xs tabular-nums text-muted-foreground">
													{stats.draft}
												</span>
											)}
										</TabsTrigger>
										<TabsTrigger value="submitted" className="gap-2">
											<span>Submitted</span>
											{stats.submitted > 0 && (
												<span className="text-xs tabular-nums text-muted-foreground">
													{stats.submitted}
												</span>
											)}
										</TabsTrigger>
										<TabsTrigger value="needs_info" className="gap-2">
											<span>Needs Info</span>
											{stats.needsInfo > 0 && (
												<span className="text-xs tabular-nums text-muted-foreground">
													{stats.needsInfo}
												</span>
											)}
										</TabsTrigger>
										<TabsTrigger value="approved" className="gap-2">
											<span>Approved</span>
											{stats.approved > 0 && (
												<span className="text-xs tabular-nums text-muted-foreground">
													{stats.approved}
												</span>
											)}
										</TabsTrigger>
										<TabsTrigger value="denied" className="gap-2">
											<span>Denied</span>
											{stats.denied > 0 && (
												<span className="text-xs tabular-nums text-muted-foreground">
													{stats.denied}
												</span>
											)}
										</TabsTrigger>
										<TabsTrigger value="completed" className="gap-2">
											<span>Completed</span>
											{stats.completed > 0 && (
												<span className="text-xs tabular-nums text-muted-foreground">
													{stats.completed}
												</span>
											)}
										</TabsTrigger>
									</TabsList>
								</div>
							</Tabs>
							<div className="relative w-full lg:max-w-sm">
								<Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
								<Input
									type="search"
									name="search"
									aria-label="Search fund requests"
									autoComplete="off"
									placeholder="Search requests…"
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="pl-10"
								/>
							</div>
						</div>
					</div>
				)}

				{/* Request List - Card Grid */}
				{!requests ? (
					<output className="grid grid-cols-1 gap-4" aria-live="polite">
						<span className="sr-only">Loading fund requests…</span>
						{[1, 2, 3, 4, 5, 6].map((i) => (
							<Skeleton key={i} className="h-32 w-full rounded-md" />
						))}
					</output>
				) : filteredRequests.length === 0 ? (
					<EmptyState
						icon={<FileText />}
						title={
							requests.length === 0
								? "No Fund Requests Yet"
								: "No Matching Requests Found"
						}
						description={
							requests.length === 0
								? "Prepare the amount, purpose, department, and supporting documents. Most requests are reviewed after the submission is complete."
								: "Try adjusting your filters or search query to find what you are looking for."
						}
						action={
							requests.length === 0 ? (
								<Button variant="outline" onClick={handleNewRequest}>
									Create a Fund Request
								</Button>
							) : undefined
						}
					/>
				) : isMobile ? (
					<MobileDataList>
						{paginatedRequests.map((r) => (
							<MobileDataListItem
								key={r._id}
								title={r.title}
								subtitle={
									CATEGORY_LABELS[r.category as keyof typeof CATEGORY_LABELS] ||
									r.category
								}
								meta={formatDate(r.createdAt)}
								trailing={
									<span className="tabular-nums">
										{formatCurrency(r.amount)}
									</span>
								}
								status={
									<Badge
										className={`${statusColors[r.status] || ""}`}
										variant="secondary"
									>
										{STATUS_LABELS[r.status as keyof typeof STATUS_LABELS] ||
											r.status}
									</Badge>
								}
								onClick={() => handleViewRequest(r)}
							/>
						))}
					</MobileDataList>
				) : (
					<div className="divide-y overflow-hidden rounded-md border">
						{paginatedRequests.map((r) => (
							<div
								key={r._id}
								className="group w-full cursor-pointer transition-colors hover:bg-muted/40"
								onClick={() => handleViewRequest(r)}
							>
								<div className="p-4">
									<div className="flex flex-col gap-3 md:flex-row md:items-center">
										{/* Main Content */}
										<div className="flex-1 min-w-0 space-y-1 w-full">
											<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
												<h3
													className="min-w-0 max-w-full truncate text-base font-semibold text-foreground"
													title={r.title}
												>
													<button
														type="button"
														className="max-w-full truncate text-left"
														onClick={(e) => {
															e.stopPropagation();
															handleViewRequest(r);
														}}
													>
														{r.title}
													</button>
												</h3>
												<Badge
													className={`${statusColors[r.status] || ""} min-h-6 px-2 py-1 text-xs`}
													variant="secondary"
												>
													<span className="flex items-center gap-1.5">
														<span className="font-medium">
															{STATUS_LABELS[
																r.status as keyof typeof STATUS_LABELS
															] || r.status}
														</span>
													</span>
												</Badge>
											</div>

											<p
												className="text-sm text-muted-foreground line-clamp-2 md:line-clamp-1 [overflow-wrap:anywhere]"
												title={r.purpose}
											>
												{r.purpose}
											</p>

											<div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-1">
												<span className="text-sm font-semibold tabular-nums text-foreground">
													{formatCurrency(r.amount)}
												</span>
												<div className="flex items-center gap-1.5">
													<div
														aria-hidden="true"
														className="w-1 h-1 rounded-full bg-muted-foreground"
													/>
													<span className="text-xs">
														{CATEGORY_LABELS[
															r.category as keyof typeof CATEGORY_LABELS
														] || r.category}
													</span>
												</div>
												<div className="flex items-center gap-1.5">
													<Clock className="w-3.5 h-3.5" />
													<span className="text-xs">
														{formatDate(r.createdAt)}
													</span>
												</div>
											</div>

											{r.status === "needs_info" && r.infoRequestNotes && (
												<div className="mt-2 p-2 bg-ds-amber-100/50 rounded border border-ds-amber-100/50 flex items-start gap-2">
													<AlertCircle className="w-3.5 h-3.5 text-tone-warning flex-shrink-0 mt-0.5" />
													<div className="min-w-0">
														<span className="text-xs font-semibold text-tone-warning block mb-0.5">
															Action Required
														</span>
														<p
															className="text-xs text-tone-warning line-clamp-1 [overflow-wrap:anywhere]"
															title={r.infoRequestNotes}
														>
															{r.infoRequestNotes}
														</p>
													</div>
												</div>
											)}
										</div>

										{/* Actions */}
										<div className="flex items-center gap-1 self-end md:self-center flex-shrink-0 border-t md:border-t-0 border-border pt-2 md:pt-0 w-full md:w-auto justify-end">
											{(r.status === "draft" || r.status === "needs_info") && (
												<Button
													variant="ghost"
													size="icon"
													onClick={(e) => {
														e.stopPropagation();
														handleEditRequest(r);
													}}
													className="h-9 w-9 text-muted-foreground hover:text-foreground"
													aria-label={`Edit ${r.title}`}
												>
													<Edit className="w-3.5 h-3.5" />
												</Button>
											)}
											{canWithdrawFundRequest(r.status) && (
												<Button
													variant="ghost"
													size="icon"
													onClick={(e) => {
														e.stopPropagation();
														void handleDeleteRequest(r);
													}}
													disabled={isDeleting}
													className="h-9 w-9 text-muted-foreground hover:text-destructive"
													aria-label={`Withdraw ${r.title}`}
													title="Withdraw request"
												>
													<Trash2 className="w-3.5 h-3.5" />
												</Button>
											)}
										</div>
									</div>
								</div>
							</div>
						))}
					</div>
				)}

				{/* Pagination */}
				{filteredRequests.length > ITEMS_PER_PAGE && (
					<div className="flex flex-col sm:flex-row items-center justify-between gap-4">
						<p className="text-sm text-muted-foreground tabular-nums">
							Showing{" "}
							{((page - 1) * ITEMS_PER_PAGE + 1).toLocaleString("en-US")} to{" "}
							{Math.min(
								page * ITEMS_PER_PAGE,
								filteredRequests.length,
							).toLocaleString("en-US")}{" "}
							of {filteredRequests.length.toLocaleString("en-US")}{" "}
							{filteredRequests.length === 1 ? "request" : "requests"}
						</p>
						<Pagination
							currentPage={page}
							totalPages={totalPages}
							onPageChange={setPage}
						/>
					</div>
				)}
			</DashboardPage>

			{/* Budget Log Modal (Officer Only) */}
			{hasOfficerAccess && (
				<BudgetLogModal
					isOpen={isBudgetLogOpen}
					onClose={() => setIsBudgetLogOpen(false)}
					department={selectedBudgetDepartment}
					requests={getBudgetRequestsForLog(selectedBudgetDepartment)}
					adjustments={getBudgetAdjustmentsForLog(selectedBudgetDepartment)}
					budgetStartDate={
						selectedBudgetDepartment === "events"
							? budgetStatsEvents?.startDate
								? new Date(budgetStatsEvents.startDate)
								: undefined
							: selectedBudgetDepartment === "projects"
								? budgetStatsProjects?.startDate
									? new Date(budgetStatsProjects.startDate)
									: undefined
								: budgetStatsInternal?.startDate
									? new Date(budgetStatsInternal.startDate)
									: undefined
					}
				/>
			)}
		</>
	);
}
