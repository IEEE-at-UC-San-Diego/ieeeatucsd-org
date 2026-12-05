import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import { useTheme } from "next-themes";
import { lazy, Suspense } from "react";
import { Toaster } from "sonner";
import { ConfirmProvider } from "@/components/dashboard/ConfirmDialog";
import { ThemeMeta, ThemeProvider, ThemeScript } from "@/components/theme";
import { AuthProvider } from "@/hooks/useAuth";
import geistSansFont from "../assets/fonts/Geist-Variable.woff2?url";
import geistMonoFont from "../assets/fonts/GeistMono-Variable.woff2?url";
import ConvexProvider from "../integrations/convex/provider";
import AppLogtoProvider from "../integrations/logto/provider";
import appCss from "../styles.css?url";

function toOrigin(rawUrl: string | undefined): string | null {
	const trimmed = rawUrl?.trim();
	if (!trimmed) return null;
	try {
		return new URL(trimmed).origin;
	} catch {
		return null;
	}
}

const convexOrigin = toOrigin(import.meta.env.VITE_CONVEX_URL);
const logtoOrigin =
	toOrigin(import.meta.env.VITE_LOGTO_ENDPOINT) ??
	"https://auth.ieeeatucsd.org";

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content:
					"width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
			},
			{
				title: "IEEE UCSD Dashboard",
			},
			{
				name: "color-scheme",
				content: "light dark",
			},
			{
				name: "theme-color",
				media: "(prefers-color-scheme: light)",
				content: "#ffffff",
			},
			{
				name: "theme-color",
				media: "(prefers-color-scheme: dark)",
				content: "#000000",
			},
			{
				name: "apple-mobile-web-app-capable",
				content: "yes",
			},
			{
				name: "apple-mobile-web-app-status-bar-style",
				content: "default",
			},
			{
				name: "apple-mobile-web-app-title",
				content: "IEEE UCSD",
			},
			{
				name: "mobile-web-app-capable",
				content: "yes",
			},
			{
				name: "description",
				content:
					"IEEE at UC San Diego member dashboard — events, reimbursements, and chapter tools.",
			},
		],
		links: [
			...(convexOrigin
				? [
						{
							rel: "preconnect",
							href: convexOrigin,
							crossOrigin: "anonymous" as const,
						},
					]
				: []),
			{
				rel: "preconnect",
				href: logtoOrigin,
			},
			{
				rel: "preload",
				href: geistSansFont,
				as: "font",
				type: "font/woff2",
				crossOrigin: "anonymous" as const,
			},
			{
				rel: "preload",
				href: geistMonoFont,
				as: "font",
				type: "font/woff2",
				crossOrigin: "anonymous" as const,
			},
			{
				rel: "stylesheet",
				href: appCss,
			},
			{
				rel: "manifest",
				href: "/manifest.json",
			},
			{
				rel: "icon",
				href: "/favicon.ico",
			},
			{
				rel: "icon",
				type: "image/png",
				sizes: "16x16",
				href: "/favicon-16x16.png",
			},
			{
				rel: "icon",
				type: "image/png",
				sizes: "32x32",
				href: "/favicon-32x32.png",
			},
			{
				rel: "icon",
				type: "image/svg+xml",
				href: "/favicon.svg",
			},
			{
				rel: "apple-touch-icon",
				sizes: "180x180",
				href: "/apple-touch-icon.png",
			},
		],
	}),

	component: RootComponent,
	shellComponent: RootDocument,
	notFoundComponent: NotFoundComponent,
});

function NotFoundComponent() {
	return (
		<div className="flex min-h-dvh items-center justify-center bg-background px-4 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
			<div className="w-full max-w-sm space-y-4 text-center">
				<h1 className="text-4xl font-bold tracking-tight text-balance">404</h1>
				<p className="text-muted-foreground">
					This page doesn’t exist. Check the URL or head back to the dashboard.
				</p>
				<a
					href="/overview"
					className="motion-press inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
				>
					Go to Dashboard
				</a>
			</div>
		</div>
	);
}

function HydrationCleanupScript() {
	return (
		<script
			dangerouslySetInnerHTML={{
				__html: [
					// Runs in <head> before React hydrates the <body>.
					// 1. Strips browser-extension-injected data-* attrs (e.g. data-qb-installed)
					// 2. Strips the serialized suppresshydrationwarning HTML attribute
					//    (React adds it during SSR but treats it as a React-internal prop during hydration)
					// 3. Uses MutationObserver to catch extensions that inject after initial parse
					`(function(){`,
					`var h=document.documentElement;`,
					`function c(){var a=h.getAttributeNames(),i=a.length;while(i--){var n=a[i];`,
					`if((n.startsWith("data-")&&!n.startsWith("data-tsd-"))||n==="suppresshydrationwarning")h.removeAttribute(n)}}`,
					`c();`,
					`var o=new MutationObserver(function(){c()});`,
					`o.observe(h,{attributes:true});`,
					`setTimeout(function(){o.disconnect()},5000);`,
					`})()`,
				].join(""),
			}}
		/>
	);
}

function RootDocument({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
				<ThemeScript />
				<HydrationCleanupScript />
			</head>
			<body suppressHydrationWarning>
				{children}
				<Scripts />
			</body>
		</html>
	);
}

function ThemedToaster() {
	const { resolvedTheme } = useTheme();
	return (
		<Toaster
			theme={resolvedTheme === "dark" ? "dark" : "light"}
			position="bottom-right"
			mobileOffset={{
				bottom: "calc(4rem + env(safe-area-inset-bottom, 0px))",
				left: "1rem",
				right: "1rem",
			}}
			toastOptions={{
				classNames: {
					toast:
						"border-border bg-popover text-popover-foreground shadow-popover",
				},
			}}
		/>
	);
}

const BreakUiPlayground = import.meta.env.DEV
	? lazy(() =>
			import("@/components/dev/BreakUiPlayground").then((m) => ({
				default: m.BreakUiPlayground,
			})),
		)
	: null;

function RootComponent() {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});

	if (pathname.startsWith("/accept-invitation/")) {
		return (
			<ThemeProvider>
				<ThemeMeta />
				<ConfirmProvider>
					<Outlet />
				</ConfirmProvider>
			</ThemeProvider>
		);
	}

	return (
		<ThemeProvider>
			<ThemeMeta />
			<AppLogtoProvider>
				<ConvexProvider>
					<AuthProvider>
						<ConfirmProvider>
							<Outlet />
						</ConfirmProvider>
						<ThemedToaster />
						{BreakUiPlayground && (
							<Suspense fallback={null}>
								<BreakUiPlayground />
							</Suspense>
						)}
					</AuthProvider>
				</ConvexProvider>
			</AppLogtoProvider>
		</ThemeProvider>
	);
}
