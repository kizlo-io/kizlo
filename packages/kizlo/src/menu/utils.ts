/**
 * The `href` a headless frontend links to. WP builds a non-custom item's `url` as an absolute same-site
 * URL, so we return its full pathname; a custom item's `url` is passed through as authored (a relative
 * path, or an absolute URL for external links). Both yield the same value for the same internal path.
 */
export function extractPath(url: string, isCustom: boolean): string {
	if (!url || url.trim() === "") return "/"

	const trimmed = url.trim()

	// Custom links are authored verbatim and may point off-site, so never strip their host.
	if (isCustom) return trimmed

	if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
		try {
			return new URL(trimmed).pathname || "/"
		} catch {
			return trimmed
		}
	}

	return trimmed
}
