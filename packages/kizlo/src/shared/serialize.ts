import type { List } from "./types"

export function emptyList<T>(): List<T> {
	return {
		items: [],
		meta: {
			has_next_page: false,
			has_prev_page: false,
			next_page: 0,
			page: 0,
			prev_page: 0,
			total_items: 0,
			total_pages: 0,
		},
	}
}
