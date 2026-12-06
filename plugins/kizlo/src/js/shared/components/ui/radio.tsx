import { CheckCircleIcon, type Icon } from "@phosphor-icons/react"
import { RadioControl } from "@wordpress/components"
import { cn } from "@/shared/lib/utils"
import { type FieldDescMode, FieldLabel } from "./field-label"

export interface RadioOption {
	label: string
	value: string
	desc?: string
	disabled?: boolean
}

export interface RadioProps {
	name: string
	options: RadioOption[]
	value?: string
	label?: string
	desc?: string
	descMode?: FieldDescMode
	disabled?: boolean
	onChange?: (value: string) => void
	className?: string
}

export function Radio({ ...props }: RadioProps) {
	return (
		<RadioControl
			label={
				(<FieldLabel label={props.label} desc={props.desc} descMode={props.descMode} />) as React.ComponentProps<
					typeof RadioControl
				>["label"]
			}
			selected={props.value}
			options={props.options.map((option) => ({ label: option.label, value: option.value }))}
			onChange={(value) => {
				props.onChange?.(value)
			}}
			className={cn("w-full", props.disabled && "pointer-events-none opacity-50", props.className)}
		/>
	)
}

export interface RadioCardOption extends RadioOption {
	icon?: Icon
	logo?: string
}

export interface RadioCardsProps {
	name: string
	options: RadioCardOption[]
	value?: string
	label?: string
	desc?: string
	descMode?: FieldDescMode
	disabled?: boolean
	columns?: number
	onChange?: (value: string) => void
	children?: (option: RadioCardOption, selected: boolean) => React.ReactNode
	className?: string
}

export function RadioCards({ columns = 2, ...props }: RadioCardsProps) {
	return (
		<div className={cn("flex w-full flex-col gap-3", props.className)}>
			{props.label ? <FieldLabel label={props.label} desc={props.desc} descMode={props.descMode} /> : null}

			<div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
				{props.options.map((option) => {
					const selected = props.value === option.value
					const disabled = props.disabled || option.disabled
					const OptionIcon = option.icon

					return (
						<label
							key={option.value}
							className={cn(
								"group relative flex cursor-pointer flex-col gap-2 rounded-lg border border-neutral-300 bg-transparent p-4 transition-colors",
								"has-focus-visible:wp-ring hover:border-primary has-focus-visible:ring-2",
								selected && "wp-ring border-primary ring-1",
								disabled && "pointer-events-none opacity-50",
							)}
						>
							<input
								type="radio"
								name={props.name}
								value={option.value}
								checked={selected}
								disabled={disabled}
								onChange={() => props.onChange?.(option.value)}
								className="sr-only"
							/>

							{props.children ? (
								props.children(option, selected)
							) : (
								<>
									{selected && <CheckCircleIcon className="absolute top-3 right-3 size-5 text-primary" weight="fill" aria-hidden="true" />}
									{option.logo || OptionIcon ? (
										<div
											className="flex size-12 items-center justify-center rounded-md border border-neutral-200 bg-white"
											aria-hidden="true"
										>
											{option.logo ? (
												<img src={option.logo} alt="" className="size-7 object-contain" />
											) : OptionIcon ? (
												<OptionIcon className={cn("size-7 text-neutral-500", selected && "text-primary")} weight="thin" />
											) : null}
										</div>
									) : null}

									<div className="pr-6">
										<h3 className="my-0 font-medium text-neutral-900 text-sm">{option.label}</h3>
										{option.desc ? <p className="my-0 text-neutral-500 text-sm leading-relaxed">{option.desc}</p> : null}
									</div>
								</>
							)}
						</label>
					)
				})}
			</div>
		</div>
	)
}
