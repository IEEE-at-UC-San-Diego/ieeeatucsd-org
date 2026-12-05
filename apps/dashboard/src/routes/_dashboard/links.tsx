import { api } from "@convex/_generated/api";
import { createFileRoute } from "@tanstack/react-router";
import {
	ExternalLink,
	Link as LinkIcon,
	Loader2,
	MoreHorizontal,
	Pencil,
	Plus,
	Tag,
	Trash2,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { useConfirm } from "@/components/dashboard/ConfirmDialog";
import {
	DashboardPage,
	EmptyState,
	PageHeader,
} from "@/components/dashboard/DashboardPage";
import {
	MobileDataList,
	MobileDataListItem,
	MobileFilters,
	ResponsiveOverlay,
} from "@/components/mobile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuthedMutation, useAuthedQuery } from "@/hooks/useAuthedConvex";
import { usePermissions } from "@/hooks/usePermissions";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { prefetchAuthedQuery } from "@/lib/prefetch/prefetch";

const searchSchema = z.object({
	q: z.string().default("").catch(""),
	category: z.string().default("all").catch("all"),
	page: z.number().int().min(1).default(1).catch(1),
});

type LinksSearch = z.infer<typeof searchSchema>;

const EMPTY_FORM = {
	title: "",
	url: "",
	category: "",
	description: "",
	shortUrl: "",
};

export const Route = createFileRoute("/_dashboard/links")({
	validateSearch: searchSchema,
	loader: (ctx) => prefetchAuthedQuery(api.links.list, undefined, ctx),
	component: LinksPage,
});

const ITEMS_PER_PAGE = 12;

function getLinkDomain(url: string) {
	try {
		return new URL(url).hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
}

function LinksPage() {
	const formId = useId();
	const isMobile = useIsMobile();
	const { hasOfficerAccess, logtoId } = usePermissions();
	const links = useAuthedQuery(api.links.list, logtoId ? { logtoId } : "skip");
	const createLink = useAuthedMutation(api.links.create);
	const updateLink = useAuthedMutation(api.links.update);
	const removeLink = useAuthedMutation(api.links.remove);

	const confirm = useConfirm();
	const { q, category: categoryFilter, page } = Route.useSearch();
	const navigate = Route.useNavigate();
	const setSearchParams = (patch: Partial<LinksSearch>) =>
		navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
	const [search, setSearchInput] = useState(q);
	const setSearch = (value: string) => {
		setSearchInput(value);
		setSearchParams({ q: value, page: 1 });
	};
	const setCategoryFilter = (category: string) =>
		setSearchParams({ category, page: 1 });
	const setPage = (nextPage: number) => setSearchParams({ page: nextPage });
	const [modalOpen, setModalOpen] = useState(false);
	const [manageLink, setManageLink] = useState<
		NonNullable<typeof links>[number] | null
	>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [deletingId, setDeletingId] = useState<string | null>(null);

	const [formTitle, setFormTitle] = useState("");
	const [formUrl, setFormUrl] = useState("");
	const [formCategory, setFormCategory] = useState("");
	const [formDescription, setFormDescription] = useState("");
	const [formShortUrl, setFormShortUrl] = useState("");
	const [initialForm, setInitialForm] = useState(EMPTY_FORM);

	const isDirty =
		modalOpen &&
		(formTitle !== initialForm.title ||
			formUrl !== initialForm.url ||
			formCategory !== initialForm.category ||
			formDescription !== initialForm.description ||
			formShortUrl !== initialForm.shortUrl);
	const confirmDiscard = useUnsavedChangesGuard(isDirty);

	const resetForm = () => {
		setFormTitle("");
		setFormUrl("");
		setFormCategory("");
		setFormDescription("");
		setFormShortUrl("");
		setInitialForm(EMPTY_FORM);
	};

	const closeFormModal = async () => {
		if (!(await confirmDiscard())) return;
		setModalOpen(false);
		setEditingId(null);
		resetForm();
	};

	const openCreateModal = () => {
		resetForm();
		setEditingId(null);
		setManageLink(null);
		setModalOpen(true);
	};

	const openEditModal = (link: NonNullable<typeof links>[number]) => {
		setEditingId(link._id);
		setFormTitle(link.title);
		setFormUrl(link.url);
		setFormCategory(link.category);
		setFormDescription(link.description || "");
		setFormShortUrl(link.shortUrl || "");
		setInitialForm({
			title: link.title,
			url: link.url,
			category: link.category,
			description: link.description || "",
			shortUrl: link.shortUrl || "",
		});
		setManageLink(null);
		setModalOpen(true);
	};

	const handleSubmit = async () => {
		if (!logtoId) return;
		if (!formTitle.trim() || !formUrl.trim() || !formCategory.trim()) {
			toast.error("Fill in the title, URL, and category, then try again.");
			return;
		}
		setIsSubmitting(true);
		try {
			if (editingId) {
				await updateLink({
					logtoId,
					id: editingId as never,
					title: formTitle,
					url: formUrl,
					category: formCategory,
					description: formDescription || undefined,
					shortUrl: formShortUrl || undefined,
				});
				toast.success("Link updated!");
			} else {
				await createLink({
					logtoId,
					title: formTitle,
					url: formUrl,
					category: formCategory,
					description: formDescription || undefined,
					shortUrl: formShortUrl || undefined,
				});
				toast.success("Link created!");
			}
			resetForm();
			setEditingId(null);
			setModalOpen(false);
		} catch (error: unknown) {
			const message =
				error instanceof Error
					? error.message
					: "Failed to save link. Check your connection and try again.";
			toast.error(message);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleDelete = async (id: string, title: string) => {
		if (!logtoId) return;
		if (
			!(await confirm({
				title: "Delete Link?",
				description: `“${title}” will be removed for everyone. This can’t be undone.`,
				confirmLabel: "Delete Link",
				destructive: true,
			}))
		)
			return;
		setDeletingId(id);
		try {
			await removeLink({ logtoId, id: id as never });
			toast.success("Link deleted");
			setManageLink(null);
		} catch {
			toast.error(
				"Failed to delete link. Check your connection and try again.",
			);
		} finally {
			setDeletingId(null);
		}
	};

	const openLink = (url: string, title: string) => {
		window.open(url, "_blank", "noopener,noreferrer");
		toast.success(`Opened ${title}`);
	};

	const categories = useMemo(() => {
		if (!links) return [];
		const cats = [...new Set(links.map((l) => l.category))];
		return cats.sort();
	}, [links]);

	const filtered = useMemo(() => {
		if (!links) return [];
		return links
			.filter((l) => {
				const matchesSearch =
					!search ||
					l.title.toLowerCase().includes(search.toLowerCase()) ||
					l.category.toLowerCase().includes(search.toLowerCase()) ||
					(l.description &&
						l.description.toLowerCase().includes(search.toLowerCase()));
				const matchesCategory =
					categoryFilter === "all" || l.category === categoryFilter;
				return matchesSearch && matchesCategory;
			})
			.sort((a, b) => b._creationTime - a._creationTime);
	}, [links, search, categoryFilter]);

	const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
	const paginated = filtered.slice(
		(page - 1) * ITEMS_PER_PAGE,
		page * ITEMS_PER_PAGE,
	);

	const activeChips =
		categoryFilter !== "all"
			? [
					{
						id: "category",
						label: categoryFilter,
						onClear: () => {
							setCategoryFilter("all");
						},
					},
				]
			: [];

	const formFields = (
		<div className="space-y-4">
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
				<div className="space-y-2">
					<Label htmlFor={`${formId}-link-title`}>Title *</Label>
					<Input
						id={`${formId}-link-title`}
						name="title"
						placeholder="e.g. IEEE UCSD Website"
						value={formTitle}
						onChange={(e) => setFormTitle(e.target.value)}
						className="h-11 text-base md:h-9 md:text-sm"
						autoComplete="off"
					/>
				</div>
				<div className="space-y-2">
					<Label htmlFor={`${formId}-link-url`}>URL *</Label>
					<Input
						id={`${formId}-link-url`}
						name="url"
						type="url"
						spellCheck={false}
						placeholder="https://example.com"
						value={formUrl}
						onChange={(e) => setFormUrl(e.target.value)}
						className="h-11 text-base md:h-9 md:text-sm"
						inputMode="url"
						autoComplete="url"
					/>
				</div>
				<div className="space-y-2">
					<Label htmlFor={`${formId}-link-category`}>Category *</Label>
					<Input
						id={`${formId}-link-category`}
						name="category"
						placeholder="e.g. General, Social Media"
						value={formCategory}
						onChange={(e) => setFormCategory(e.target.value)}
						className="h-11 text-base md:h-9 md:text-sm"
						autoComplete="off"
					/>
				</div>
				<div className="space-y-2">
					<Label htmlFor={`${formId}-link-short`}>Short URL</Label>
					<Input
						id={`${formId}-link-short`}
						name="shortUrl"
						spellCheck={false}
						placeholder="e.g. ieee-ucsd"
						value={formShortUrl}
						onChange={(e) => setFormShortUrl(e.target.value)}
						className="h-11 text-base md:h-9 md:text-sm"
						autoComplete="off"
					/>
				</div>
			</div>
			<div className="space-y-2">
				<Label htmlFor={`${formId}-link-description`}>Description</Label>
				<Textarea
					id={`${formId}-link-description`}
					name="description"
					autoComplete="off"
					placeholder="Brief description…"
					value={formDescription}
					onChange={(e) => setFormDescription(e.target.value)}
					rows={2}
					className="text-base md:text-sm"
				/>
			</div>
		</div>
	);

	return (
		<DashboardPage width="wide" variant="list">
			<PageHeader
				title="Links"
				description="Quick access to important IEEE UCSD resources."
				hideTitleOnMobile
				actions={
					hasOfficerAccess ? (
						<Button
							onClick={openCreateModal}
							className="h-11 w-full sm:h-9 sm:w-auto"
						>
							<Plus className="mr-2 h-4 w-4" />
							Add Link
						</Button>
					) : undefined
				}
			/>

			{isMobile ? (
				<MobileFilters
					searchValue={search}
					onSearchChange={(value) => {
						setSearch(value);
					}}
					searchPlaceholder="Search links…"
					activeChips={activeChips}
					activeFilterCount={categoryFilter !== "all" ? 1 : 0}
					onClearAll={() => {
						setCategoryFilter("all");
					}}
					onReset={() => {
						setCategoryFilter("all");
					}}
					sheetTitle="Category"
					sheetContent={
						<div className="space-y-2">
							<Button
								variant={categoryFilter === "all" ? "default" : "outline"}
								className="h-11 w-full justify-start"
								onClick={() => setCategoryFilter("all")}
							>
								<Tag className="mr-2 h-4 w-4" />
								All Categories
							</Button>
							{categories.map((cat) => (
								<Button
									key={cat}
									variant={categoryFilter === cat ? "default" : "outline"}
									className="h-11 w-full justify-start"
									onClick={() => setCategoryFilter(cat)}
								>
									{cat}
								</Button>
							))}
						</div>
					}
				/>
			) : (
				<div className="space-y-3">
					<div className="relative max-w-sm">
						<Input
							name="q"
							aria-label="Search links"
							autoComplete="off"
							placeholder="Search links…"
							value={search}
							onChange={(e) => {
								setSearch(e.target.value);
							}}
							className="pl-3"
							type="search"
						/>
					</div>
					{categories.length > 0 && (
						<div className="flex flex-wrap gap-2">
							<Button
								variant={categoryFilter === "all" ? "default" : "outline"}
								size="sm"
								onClick={() => {
									setCategoryFilter("all");
								}}
							>
								<Tag className="mr-1 h-3 w-3" />
								All
							</Button>
							{categories.map((cat) => (
								<Button
									key={cat}
									variant={categoryFilter === cat ? "default" : "outline"}
									size="sm"
									onClick={() => {
										setCategoryFilter(cat);
									}}
								>
									{cat}
								</Button>
							))}
						</div>
					)}
				</div>
			)}

			{!links ? (
				isMobile ? (
					<div className="space-y-2">
						{[1, 2, 3, 4].map((i) => (
							<Skeleton key={i} className="h-14 w-full rounded-none" />
						))}
					</div>
				) : (
					<div className="divide-y overflow-hidden rounded-md border">
						{[1, 2, 3, 4, 5, 6].map((i) => (
							<div
								key={i}
								className="flex items-center justify-between gap-4 px-4 py-3"
							>
								<div className="min-w-0 flex-1 space-y-1.5">
									<Skeleton className="h-5 w-48 max-w-full" />
									<Skeleton className="h-4 w-72 max-w-full" />
								</div>
								<Skeleton className="hidden h-4 w-20 shrink-0 sm:block" />
							</div>
						))}
					</div>
				)
			) : paginated.length > 0 ? (
				<>
					{isMobile ? (
						<MobileDataList>
							{paginated.map((link) => (
								<MobileDataListItem
									key={link._id}
									leading={
										<LinkIcon className="size-4 text-muted-foreground" />
									}
									title={link.title}
									subtitle={getLinkDomain(link.url)}
									status={
										<span className="text-xs text-muted-foreground">
											{link.category}
										</span>
									}
									trailing={
										<ExternalLink
											className="size-4 text-muted-foreground"
											aria-hidden
										/>
									}
									showChevron={false}
									onClick={() => openLink(link.url, link.title)}
									actions={
										hasOfficerAccess ? (
											<Button
												variant="ghost"
												size="icon"
												className="size-11"
												aria-label={`Manage ${link.title}`}
												onClick={() => setManageLink(link)}
											>
												<MoreHorizontal className="size-4" />
											</Button>
										) : undefined
									}
								/>
							))}
						</MobileDataList>
					) : (
						<div className="divide-y overflow-hidden rounded-md border">
							{paginated.map((link) => (
								<div
									key={link._id}
									className="group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/40"
								>
									<a
										href={link.url}
										target="_blank"
										rel="noopener noreferrer"
										className="flex min-w-0 flex-1 items-center gap-4"
									>
										<div className="min-w-0 flex-1">
											<p className="flex min-w-0 items-center gap-1.5 font-medium">
												<span className="min-w-0 truncate" title={link.title}>
													{link.title}
												</span>
												<ExternalLink
													className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
													aria-hidden
												/>
											</p>
											<p
												className="truncate text-sm text-muted-foreground"
												title={link.description || getLinkDomain(link.url)}
											>
												{link.description || getLinkDomain(link.url)}
											</p>
										</div>
										<span
											className="hidden max-w-[160px] shrink-0 truncate text-sm text-muted-foreground sm:block"
											title={link.category}
										>
											{link.category}
										</span>
									</a>
									{hasOfficerAccess && (
										<div className="flex shrink-0 gap-1">
											<Button
												variant="ghost"
												size="sm"
												className="h-9 w-9 p-0"
												onClick={(e) => {
													e.preventDefault();
													openEditModal(link);
												}}
												aria-label={`Edit ${link.title}`}
											>
												<Pencil className="h-3.5 w-3.5" />
											</Button>
											<Button
												variant="ghost"
												size="sm"
												className="h-9 w-9 p-0 text-muted-foreground hover:text-tone-danger"
												disabled={deletingId === link._id}
												onClick={(e) => {
													e.preventDefault();
													handleDelete(link._id, link.title);
												}}
												aria-label={`Delete ${link.title}`}
											>
												{deletingId === link._id ? (
													<Loader2 className="h-3.5 w-3.5 animate-spin" />
												) : (
													<Trash2 className="h-3.5 w-3.5" />
												)}
											</Button>
										</div>
									)}
								</div>
							))}
						</div>
					)}
					<Pagination
						currentPage={page}
						totalPages={totalPages}
						onPageChange={setPage}
					/>
				</>
			) : (
				<EmptyState
					icon={<LinkIcon className="size-10 opacity-50" />}
					title="No Links Found"
					description={
						search || categoryFilter !== "all"
							? "Try adjusting your search or filters."
							: "Links will appear here when added."
					}
				/>
			)}

			<ResponsiveOverlay
				open={modalOpen}
				onOpenChange={(open) => {
					if (!open) void closeFormModal();
				}}
				title={editingId ? "Edit Link" : "Add New Link"}
				variant="large-sheet"
				footer={
					<div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
						<Button
							variant="outline"
							className="h-11 sm:h-9"
							onClick={() => void closeFormModal()}
						>
							Cancel
						</Button>
						<Button
							className="relative h-11 sm:h-9"
							onClick={handleSubmit}
							disabled={isSubmitting}
						>
							<span className={isSubmitting ? "invisible" : undefined}>
								{editingId ? "Update Link" : "Create Link"}
							</span>
							{isSubmitting && (
								<Loader2
									className="absolute h-4 w-4 animate-spin"
									aria-hidden="true"
								/>
							)}
						</Button>
					</div>
				}
			>
				{formFields}
			</ResponsiveOverlay>

			{hasOfficerAccess && (
				<ResponsiveOverlay
					open={Boolean(manageLink)}
					onOpenChange={(open) => {
						if (!open) setManageLink(null);
					}}
					title={manageLink?.title ?? "Manage Link"}
					description={manageLink ? getLinkDomain(manageLink.url) : undefined}
					variant="sheet"
				>
					<div className="space-y-2 pb-2">
						<Button
							variant="outline"
							className="h-12 w-full justify-start gap-3"
							onClick={() => {
								if (manageLink) openLink(manageLink.url, manageLink.title);
							}}
						>
							<ExternalLink className="size-4" />
							Open Link
						</Button>
						<Button
							variant="outline"
							className="h-12 w-full justify-start gap-3"
							onClick={() => {
								if (manageLink) openEditModal(manageLink);
							}}
						>
							<Pencil className="size-4" />
							Edit Link
						</Button>
						<Button
							variant="outline"
							className="h-12 w-full justify-start gap-3 text-muted-foreground hover:bg-ds-red-100 hover:text-tone-danger"
							disabled={deletingId === manageLink?._id}
							onClick={() => {
								if (manageLink) handleDelete(manageLink._id, manageLink.title);
							}}
						>
							{deletingId === manageLink?._id ? (
								<Loader2 className="size-4 animate-spin" />
							) : (
								<Trash2 className="size-4" />
							)}
							Delete Link
						</Button>
					</div>
				</ResponsiveOverlay>
			)}
		</DashboardPage>
	);
}
