import { createFileRoute } from "@tanstack/react-router"
import { createApiHandlers } from "kizlo/tanstack-start/server"
import { server } from "../../../lib/server"

export const Route = createFileRoute("/api/kizlo/webhooks")({
	server: { handlers: createApiHandlers(server.handler) },
})
