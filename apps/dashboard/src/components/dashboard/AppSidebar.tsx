import { Link } from "@tanstack/react-router";
import { ChevronRight, LogOut, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/dashboard/ConfirmDialog";
import { OfficerAiChat } from "@/components/dashboard/shared/OfficerAiChat";
import { UserAvatarFallback } from "@/components/dashboard/UserAvatarFallback";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import {
	NAVIGATION_PATHS,
	type NavigationCategory,
	navigationCategories,
} from "@/config/navigation";
import { useAuth } from "@/hooks/useAuth";

interface AppSidebarProps {
	currentPath?: string;
}

export function AppSidebar({ currentPath = "" }: AppSidebarProps) {
	const { user, userRole, isLoading, signOut } = useAuth();
	const confirm = useConfirm();
	const activeGroup = navigationCategories.find((category) =>
		category.items.some((item) => item.href === currentPath),
	)?.title;
	const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => {
		if (typeof window !== "undefined") {
			try {
				const saved = window.localStorage.getItem("ieee-sidebar-groups");
				if (saved) {
					const parsed = JSON.parse(saved);
					if (Array.isArray(parsed)) return new Set(parsed as string[]);
				}
			} catch {
				// Ignore malformed localStorage entries
			}
		}
		return new Set(
			[activeGroup || navigationCategories[0]?.title].filter(Boolean),
		);
	});
	const [accountMenuOpen, setAccountMenuOpen] = useState(false);

	const isActiveRoute = (href: string): boolean => {
		if (currentPath === "/" || currentPath === "") {
			return href === NAVIGATION_PATHS.OVERVIEW;
		}
		return currentPath === href;
	};

	const canAccessCategory = (category: NavigationCategory): boolean => {
		if (!category.requiresRole || !userRole) return true;
		return category.requiresRole.includes(userRole);
	};

	const filterBySponsorTier = (
		items: NavigationCategory["items"],
	): NavigationCategory["items"] => {
		return items.filter((item) => {
			if (
				item.href === NAVIGATION_PATHS.RESUME_DATABASE &&
				userRole === "Sponsor" &&
				user?.sponsorTier === "Bronze"
			) {
				return false;
			}
			return true;
		});
	};

	const toggleGroup = (title: string) => {
		setExpandedGroups((prev) => {
			const newSet = new Set(prev);
			if (newSet.has(title)) {
				newSet.delete(title);
			} else {
				newSet.add(title);
			}
			return newSet;
		});
	};

	useEffect(() => {
		if (!activeGroup) return;
		setExpandedGroups((current) => {
			if (current.has(activeGroup)) return current;
			return new Set([...current, activeGroup]);
		});
	}, [activeGroup]);

	useEffect(() => {
		window.localStorage.setItem(
			"ieee-sidebar-groups",
			JSON.stringify([...expandedGroups]),
		);
	}, [expandedGroups]);

	const filteredCategories = userRole
		? navigationCategories.filter(canAccessCategory)
		: [];

	return (
		<Sidebar collapsible="icon" className="border-r">
			<SidebarHeader className="flex h-12 shrink-0 justify-center border-b px-4 py-0">
				<Link to="/overview" className="flex items-center gap-2 group">
					<img
						src="/logos/blue_logo_only.svg"
						alt="IEEE UCSD Logo"
						width={28}
						height={28}
						className="h-7 w-7 shrink-0"
					/>
					<span className="text-base font-semibold tracking-[-0.02em] group-data-[collapsible=icon]:hidden">
						IEEE UCSD
					</span>
				</Link>
			</SidebarHeader>

			<SidebarContent>
				{isLoading ? (
					<div className="space-y-4 p-4">
						{[1, 2, 3].map((i) => (
							<div key={i} className="space-y-2">
								<Skeleton className="h-4 w-24" />
								<Skeleton className="h-8 w-full" />
								<Skeleton className="h-8 w-full" />
							</div>
						))}
					</div>
				) : (
					filteredCategories.map((category) => (
						<SidebarGroup key={category.title}>
							<SidebarGroupLabel asChild>
								<button
									type="button"
									className="flex h-10 w-full cursor-pointer items-center justify-between rounded-[4px] transition-[color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:scale-[0.98]"
									onClick={() => toggleGroup(category.title)}
									aria-expanded={expandedGroups.has(category.title)}
								>
									<span>{category.title}</span>
									<ChevronRight
										className={`h-4 w-4 shrink-0 transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none ${
											expandedGroups.has(category.title) ? "rotate-90" : ""
										}`}
									/>
								</button>
							</SidebarGroupLabel>
							{expandedGroups.has(category.title) && (
								<SidebarGroupContent>
									<SidebarMenu>
										{filterBySponsorTier(category.items).map((item) => {
											const isActive = isActiveRoute(item.href);
											const Icon = item.icon;
											return (
												<SidebarMenuItem key={item.href}>
													<SidebarMenuButton asChild isActive={isActive}>
														<Link to={item.href}>
															<Icon className="h-4 w-4" />
															<span>{item.label}</span>
														</Link>
													</SidebarMenuButton>
												</SidebarMenuItem>
											);
										})}
									</SidebarMenu>
								</SidebarGroupContent>
							)}
						</SidebarGroup>
					))
				)}
			</SidebarContent>

			<SidebarFooter className="border-t p-2">
				<div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
					{["General Officer", "Executive Officer", "Administrator"].includes(
						userRole || "",
					) &&
						user?.aiFeaturesEnabled !== false && (
							<div className="shrink-0">
								<OfficerAiChat />
							</div>
						)}
					<div className="flex min-w-0 flex-1 items-center group-data-[collapsible=icon]:w-full group-data-[collapsible=icon]:flex-none">
						<DropdownMenu
							open={accountMenuOpen}
							onOpenChange={setAccountMenuOpen}
						>
							<DropdownMenuTrigger asChild>
								<Button
									variant="ghost"
									className="min-w-0 flex-1 justify-start gap-2 group-data-[collapsible=icon]:w-full group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2"
								>
									<Avatar size="sm">
										<AvatarImage
											src={user?.avatar}
											alt={user?.name || "User"}
										/>
										<AvatarFallback>
											<UserAvatarFallback
												name={user?.name || "User"}
												size="sm"
												className="size-full text-xs"
											/>
										</AvatarFallback>
									</Avatar>
									<span
										className="group-data-[collapsible=icon]:hidden truncate"
										title={user?.name || "User"}
									>
										{user?.name || "User"}
									</span>
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" className="w-56">
								<DropdownMenuLabel>
									<div className="flex items-center gap-2">
										<Avatar size="sm">
											<AvatarImage
												src={user?.avatar}
												alt={user?.name || "User"}
											/>
											<AvatarFallback>
												<UserAvatarFallback
													name={user?.name || "User"}
													size="sm"
													className="h-6 w-6 text-xs"
												/>
											</AvatarFallback>
										</Avatar>
										<div className="min-w-0">
											<p
												className="truncate font-semibold"
												title={user?.name || "User"}
											>
												{user?.name || "User"}
											</p>
											<p
												className="truncate text-sm text-muted-foreground"
												title={user?.email}
											>
												{user?.email}
											</p>
										</div>
									</div>
								</DropdownMenuLabel>
								<DropdownMenuSeparator />
								<DropdownMenuItem asChild>
									<Link to="/settings" className="flex items-center gap-2">
										<Settings className="h-4 w-4" />
										Settings
									</Link>
								</DropdownMenuItem>
								<DropdownMenuItem
									onClick={async () => {
										if (
											!(await confirm({
												title: "Sign Out?",
												description:
													"You’ll need to sign in again to use the dashboard.",
												confirmLabel: "Sign Out",
											}))
										)
											return;
										void signOut();
									}}
									className="flex items-center gap-2"
								>
									<LogOut className="h-4 w-4" />
									Sign Out
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</div>
			</SidebarFooter>
		</Sidebar>
	);
}
