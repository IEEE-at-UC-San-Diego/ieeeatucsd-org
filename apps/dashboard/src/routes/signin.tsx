import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { DashboardLoadingShell } from "@/components/dashboard/DashboardLoadingShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { AuthFlow } from "@/lib/auth/AuthFlow";
import { logAuthEvent } from "@/lib/auth/logging";

export const Route = createFileRoute("/signin")({
	component: SignInPage,
});

function SignInPage() {
	const {
		signIn,
		signOut,
		retryAccountSetup,
		isAuthenticated,
		isLoading,
		accountSetup,
		authFailureReason,
		user,
	} = useAuth();
	const navigate = useNavigate();
	const reason = useMemo(() => {
		if (typeof window === "undefined") return null;
		return new URLSearchParams(window.location.search).get("reason");
	}, []);

	useEffect(() => {
		if (!isLoading && user && !authFailureReason) {
			// Successful auth means future soft recoveries in this tab can retry.
			AuthFlow.clearRecoveryLatches();
			navigate({ to: "/overview", replace: true });
		}
	}, [authFailureReason, isLoading, user, navigate]);

	useEffect(() => {
		if (typeof window === "undefined") return;
		if (reason !== "stale-callback" && reason !== "session-init") return;

		// Native soft-recovery lands here with Logto still authenticated. Prefer
		// re-entering the dashboard (re-bootstrap) over forcing another OAuth hop.
		// Cap one attempt per failure cascade; successful bootstrap clears the latch.
		if (reason === "session-init" && !isLoading && isAuthenticated) {
			if (!window.sessionStorage.getItem(AuthFlow.REBOOTSTRAP_LATCH_KEY)) {
				window.sessionStorage.setItem(AuthFlow.REBOOTSTRAP_LATCH_KEY, "1");
				logAuthEvent("signin_retry_rebootstrap", { reason });
				navigate({ to: "/overview", replace: true });
				return;
			}
		}

		if (isLoading || isAuthenticated) return;

		// Hard recovery cleared Logto tokens; drop the soft-rebootstrap latch.
		window.sessionStorage.removeItem(AuthFlow.REBOOTSTRAP_LATCH_KEY);

		const storageKey = `auth-retry:${reason}`;
		if (window.sessionStorage.getItem(storageKey)) return;

		window.sessionStorage.setItem(storageKey, "1");
		logAuthEvent("signin_retry_triggered", { reason });
		signIn();
	}, [reason, signIn, isLoading, isAuthenticated, navigate]);

	const handleSignIn = () => {
		signIn();
	};

	// The card is this page. Holding the dashboard shell while Logto reads an
	// empty session paints the wrong layout, then swaps in the card. A restored
	// session leaves for the dashboard, and that frame matches the shell.
	const isSignedIn = isAuthenticated && !authFailureReason;
	const accountMissing = isSignedIn && !user && accountSetup !== "pending";
	if (isSignedIn && !accountMissing) {
		return <DashboardLoadingShell title="Overview" />;
	}

	return (
		<div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-ds-background-200 px-4 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8">
			<div className="relative z-10 w-full max-w-md">
				<div className="rounded-md border bg-card px-6 py-10 shadow-raised sm:px-10">
					<div className="mb-8 text-center">
						<div className="mb-6 flex justify-center">
							<img
								src="/logos/blue_logo_only.svg"
								alt="IEEE UCSD Logo"
								width={80}
								height={80}
								fetchPriority="high"
								className="h-20 w-20"
							/>
						</div>
						{accountMissing ? (
							<div role="alert">
								<h1 className="mb-2 text-2xl font-semibold tracking-[-0.04em] text-balance text-foreground">
									We Couldn’t Set Up Your Account
								</h1>
								<p className="text-sm leading-5 text-pretty text-muted-foreground">
									You’re signed in with Google, but we couldn’t create your
									dashboard account. Try again in a moment, or sign out to use a
									different Google account.
								</p>
							</div>
						) : (
							<>
								<h1 className="mb-2 text-2xl font-semibold tracking-[-0.04em] text-balance text-foreground">
									Welcome
								</h1>
								<p className="text-sm leading-5 text-muted-foreground">
									Sign in to the{" "}
									<span className="font-medium text-foreground">
										IEEE Student Branch at UC San Diego
									</span>{" "}
									dashboard
								</p>
								{reason === "session-init" && (
									<output className="block mt-3 text-sm text-tone-warning">
										Session initialization failed. Sign in again.
									</output>
								)}
								{reason === "stale-callback" && (
									<output className="block mt-3 text-sm text-tone-warning">
										Your previous sign-in callback expired. Retrying sign-in
										now.
									</output>
								)}
							</>
						)}
					</div>

					{accountMissing ? (
						<div className="space-y-3">
							<Button
								onClick={retryAccountSetup}
								disabled={accountSetup === "retrying"}
								className="w-full"
								size="lg"
							>
								{accountSetup === "retrying" ? "Trying Again…" : "Try Again"}
							</Button>
							<Button
								variant="outline"
								onClick={signOut}
								className="w-full"
								size="lg"
							>
								Sign Out
							</Button>
						</div>
					) : (
						<div>
							<Button
								onClick={handleSignIn}
								disabled={isLoading}
								className="h-12 w-full text-base"
								size="lg"
							>
								Continue with Google
							</Button>
						</div>
					)}

					<div className="mt-8 border-t pt-6 text-center text-sm text-muted-foreground">
						Need access?{" "}
						<a
							href="mailto:president@ieeeatucsd.org"
							className="font-medium text-tone-info hover:underline"
						>
							Contact IEEE UCSD
						</a>
					</div>
				</div>
			</div>
		</div>
	);
}
