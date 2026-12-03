import { type LogtoConfig, LogtoProvider, UserScope } from "@logto/react";
import { useEffect, useState } from "react";

const defaultScopes: string[] = [
	UserScope.Email,
	UserScope.Profile,
	UserScope.CustomData,
	UserScope.Organizations,
];

function parseLogtoScopes(rawScopes: string | undefined): string[] {
	if (!rawScopes) return defaultScopes;
	const scopes = rawScopes
		.split(",")
		.map((scope) => scope.trim())
		.filter(Boolean);
	return scopes.length > 0 ? scopes : defaultScopes;
}

const DEFAULT_LOGTO_ENDPOINT = "https://auth.ieeeatucsd.org";

function resolveLogtoEndpoint(rawEndpoint: string | undefined): string {
	const trimmed = rawEndpoint?.trim();
	if (!trimmed) return DEFAULT_LOGTO_ENDPOINT;

	try {
		return new URL(trimmed).toString();
	} catch {
		console.error(`Invalid VITE_LOGTO_ENDPOINT: ${trimmed}`);
		return DEFAULT_LOGTO_ENDPOINT;
	}
}

const logtoConfig: LogtoConfig = {
	endpoint: resolveLogtoEndpoint(import.meta.env.VITE_LOGTO_ENDPOINT),
	appId: import.meta.env.VITE_LOGTO_APP_ID?.trim() || "",
	scopes: parseLogtoScopes(import.meta.env.VITE_LOGTO_SCOPES),
	includeReservedScopes: true,
};

export default function AppLogtoProvider({
	children,
}: {
	children: React.ReactNode;
}) {
	// @logto/react reads window and localStorage, so LogtoProvider mounts after
	// hydration. The page still has to paint on the server: a dashboard skeleton
	// here is a different layout from sign-in, privacy, and terms, and the real
	// page then jumps in when the client takes over. AuthProvider and the
	// callback route skip useLogto() until this same mount.
	const [isClient, setIsClient] = useState(false);
	useEffect(() => {
		setIsClient(true);
	}, []);

	if (!isClient) {
		return children;
	}

	return <LogtoProvider config={logtoConfig}>{children}</LogtoProvider>;
}
