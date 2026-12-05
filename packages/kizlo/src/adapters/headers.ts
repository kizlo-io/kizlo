/** Read incoming headers lazily from the framework's current request. */
export interface HeadersAdapter {
	getAll(): HeadersInit | Promise<HeadersInit>
}

export function createHeadersAdapter(adapter: HeadersAdapter): HeadersAdapter {
	return adapter
}

/** Incoming headers are read-only; returned Headers objects are independent copies. */
export class HeadersStorage {
	private readonly adapter: HeadersAdapter

	constructor(adapter: HeadersAdapter) {
		this.adapter = adapter
	}

	async get(name: string): Promise<string | null> {
		return (await this.getAll()).get(name)
	}

	async has(name: string): Promise<boolean> {
		return (await this.getAll()).has(name)
	}

	async getAll(): Promise<Headers> {
		return new Headers(await this.adapter.getAll())
	}
}
