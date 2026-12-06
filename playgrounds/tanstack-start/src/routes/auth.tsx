import { createFileRoute, Outlet } from "@tanstack/react-router"
import { readAuthEnvironment } from "../lib/actions"

export const Route = createFileRoute("/auth")({ loader: () => readAuthEnvironment(), component: Outlet })
