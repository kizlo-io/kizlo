export type LogLevel = "debug" | "info" | "warn" | "error"

export interface LogPayload {
	/** Severity of the record: `debug`, `info`, `warn`, or `error`. */
	level: LogLevel
	/** The log message. */
	message: string
	/** When the record was created. */
	timestamp: Date
	/** Structured fields attached to the call, if any. */
	context?: Record<string, unknown>
	/** The associated error, present on `error`-level records that pass one. */
	error?: Error
}

export type LoggerAdapter = (payload: LogPayload) => void | Promise<void>

/** Author a custom logger adapter. Types your handler against the {@link LoggerAdapter} contract. */
export function createLoggerAdapter(adapter: LoggerAdapter): LoggerAdapter {
	return adapter
}

export interface Logger {
	debug(message: string, context?: Record<string, unknown>): void
	info(message: string, context?: Record<string, unknown>): void
	warn(message: string, context?: Record<string, unknown>): void
	error(message: string, error?: Error, context?: Record<string, unknown>): void
	child(context: Record<string, unknown>): Logger
}

export interface ConsoleLogAdapterOptions {
	/**
	 * Which levels to log. `true` means all, an array means only those.
	 * Default: all levels.
	 */
	levels?: boolean | LogLevel[]
}

export function consoleLog(opts: ConsoleLogAdapterOptions = {}): LoggerAdapter {
	const levelsOpt = opts.levels ?? true
	const allowed: Set<LogLevel> | null = levelsOpt === true ? null : new Set(levelsOpt === false ? [] : levelsOpt)

	return (payload) => {
		if (allowed && !allowed.has(payload.level)) return

		const { level, message, timestamp, context, error } = payload
		const prefix = `[${timestamp.toISOString()}] [${level.toUpperCase()}]`
		const args: unknown[] = [prefix, message]
		if (context) args.push(context)
		if (error) args.push(error)

		switch (level) {
			case "debug":
				console.debug(...args)
				break
			case "info":
				console.info(...args)
				break
			case "warn":
				console.warn(...args)
				break
			case "error":
				console.error(...args)
				break
		}
	}
}

export const noopAdapter: LoggerAdapter = () => {}

/** Build the shared logger service from its adapter. */
export function createLogger(adapter: LoggerAdapter = noopAdapter): Logger {
	function build(bound: Record<string, unknown>): Logger {
		const emit = (level: LogLevel, message: string, context?: Record<string, unknown>, error?: Error) => {
			const fields = { ...bound, ...context }
			void adapter({ level, message, error, timestamp: new Date(), context: Object.keys(fields).length ? fields : undefined })
		}
		return {
			debug: (message, context) => emit("debug", message, context),
			info: (message, context) => emit("info", message, context),
			warn: (message, context) => emit("warn", message, context),
			error: (message, error, context) => emit("error", message, context, error),
			child: (context) => build({ ...bound, ...context }),
		}
	}
	return build({})
}
