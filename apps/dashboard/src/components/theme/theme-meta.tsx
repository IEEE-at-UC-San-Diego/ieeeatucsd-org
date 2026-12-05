import { useTheme } from "next-themes";
import { useEffect } from "react";

const LIGHT_THEME_COLOR = "#ffffff";
const DARK_THEME_COLOR = "#000000";

/** Keeps theme-color meta + status bar in sync with the resolved theme. */
export function ThemeMeta() {
	const { resolvedTheme } = useTheme();

	useEffect(() => {
		const isDark = resolvedTheme === "dark";
		const color = isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;

		const metas = document.querySelectorAll('meta[name="theme-color"]');
		if (metas.length === 0) {
			const meta = document.createElement("meta");
			meta.setAttribute("name", "theme-color");
			meta.setAttribute("content", color);
			document.head.appendChild(meta);
		} else {
			for (const meta of metas) {
				meta.setAttribute("content", color);
			}
		}

		const statusBar = document.querySelector(
			'meta[name="apple-mobile-web-app-status-bar-style"]',
		);
		if (statusBar) {
			statusBar.setAttribute(
				"content",
				isDark ? "black-translucent" : "default",
			);
		}
	}, [resolvedTheme]);

	return null;
}
