import type { IntrospectionApi, IntrospectionDocument } from "./introspection"

/** Browser visibility is opt-in; authorization is still enforced by WordPress. */
export function projectBrowserIntrospection(document: IntrospectionDocument): IntrospectionDocument {
	const apis: Record<string, IntrospectionApi> = {}
	for (const [id, api] of Object.entries(document.apis)) {
		const paths: IntrospectionApi["paths"] = {}
		for (const [path, operations] of Object.entries(api.paths)) {
			for (const [name, operation] of Object.entries(operations)) {
				if (!operation.access || operation.access === "admin") continue
				const kept = paths[path] ?? {}
				kept[name] = operation
				paths[path] = kept
			}
		}
		if (Object.keys(paths).length) apis[id] = { namespace: api.namespace, paths }
	}
	return { ...document, apis }
}
