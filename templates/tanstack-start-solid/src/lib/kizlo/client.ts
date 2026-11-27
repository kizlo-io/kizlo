import { createIsomorphicFn } from "@tanstack/solid-start"

export const getClient = createIsomorphicFn()
	.server(async () => (await import("./server")).client)
	.client(async () => (await import("./browser")).getBrowserClient())
