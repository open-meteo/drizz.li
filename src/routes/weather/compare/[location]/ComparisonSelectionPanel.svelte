<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';

	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import XIcon from '@lucide/svelte/icons/x';

	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';

	import * as m from '#lib/paraglide/messages.js';

	interface Option {
		value: string;
		label: string;
		metadata?: string;
	}

	interface OptionGroup {
		value: string;
		label: string;
		options: Option[];
	}

	interface Props {
		mode: 'models' | 'variables';
		groups: OptionGroup[];
		selected: string[];
		onToggle: (value: string) => void;
		onToggleGroup: (values: string[], select: boolean) => void;
		onRestoreDefaults?: () => void;
	}

	let { mode, groups, selected, onToggle, onToggleGroup, onRestoreDefaults }: Props = $props();

	// The selection itself is the resting state: a handful of chips. Everything
	// there is to choose from only unfolds on request, since dozens of models
	// and variables listed at once bury the few that are in use.
	let open = $state(false);
	let search = $state('');
	const expandedGroups = new SvelteSet<string>();
	let normalizedSearch = $derived(search.trim().toLocaleLowerCase());

	let optionByValue = $derived(
		new Map(groups.flatMap((group) => group.options.map((option) => [option.value, option])))
	);
	let selectedOptions = $derived(
		selected.flatMap((value) => {
			const option = optionByValue.get(value);
			return option ? [option] : [];
		})
	);

	let visibleGroups = $derived.by(() =>
		groups.flatMap((group) => {
			if (!normalizedSearch) return [group];
			const options = group.options.filter((option) =>
				`${group.label} ${option.label} ${option.value} ${option.metadata ?? ''}`
					.toLocaleLowerCase()
					.includes(normalizedSearch)
			);
			return options.length > 0 ? [{ ...group, options }] : [];
		})
	);

	function toggleOpen(): void {
		open = !open;
		search = '';
		if (!open) return;
		// Open on the groups in use and leave the others folded, so the list
		// reads as an overview of what exists before it shows every option.
		expandedGroups.clear();
		for (const group of groups) {
			if (group.options.some((option) => selected.includes(option.value))) {
				expandedGroups.add(group.value);
			}
		}
	}

	function toggleGroup(value: string): void {
		if (expandedGroups.has(value)) expandedGroups.delete(value);
		else expandedGroups.add(value);
	}

	function groupSelection(group: OptionGroup): { count: number; all: boolean; partial: boolean } {
		const count = group.options.filter((option) => selected.includes(option.value)).length;
		return {
			count,
			all: count === group.options.length,
			partial: count > 0 && count < group.options.length
		};
	}
</script>

<div class="mt-3">
	<div class="flex flex-wrap items-center gap-2">
		{#each selectedOptions as option (option.value)}
			<span
				class="inline-flex min-h-8 items-center gap-0.5 rounded-full border border-border/70 bg-card py-0.5 pr-1 pl-3 text-sm font-medium"
			>
				{option.label}
				<button
					type="button"
					class="flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
					aria-label={mode === 'models'
						? m.compare_remove_model({ model: option.label })
						: m.customizer_remove({ variable: option.label })}
					onclick={() => onToggle(option.value)}
				>
					<XIcon class="size-3.5" />
				</button>
			</span>
		{/each}
		<button
			type="button"
			class="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-primary/40 bg-primary/5 py-0.5 pr-2 pl-3 text-sm font-semibold text-primary hover:bg-primary/10"
			aria-expanded={open}
			aria-controls="panel_{mode}_options"
			onclick={toggleOpen}
		>
			{mode === 'models' ? m.compare_edit_models() : m.compare_edit_variables()}
			<ChevronDownIcon class="size-4 transition-transform {open ? 'rotate-180' : ''}" />
		</button>
	</div>

	{#if open}
		<div
			id="panel_{mode}_options"
			class="mt-3 overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm"
		>
			<div class="border-b border-border/70 bg-muted/20 p-3 sm:p-4">
				<Input
					type="search"
					bind:value={search}
					placeholder={mode === 'models' ? m.compare_search_models() : m.compare_search_variables()}
					aria-label={mode === 'models' ? m.compare_search_models() : m.compare_search_variables()}
				/>
			</div>

			{#if visibleGroups.length > 0}
				<div class="divide-y divide-border/60">
					{#each visibleGroups as visibleGroup (visibleGroup.value)}
						{@const fullGroup =
							groups.find((group) => group.value === visibleGroup.value) ?? visibleGroup}
						{@const selection = groupSelection(fullGroup)}
						<!-- a search shows its matches without making the reader unfold them -->
						{@const expanded = normalizedSearch !== '' || expandedGroups.has(fullGroup.value)}
						<section>
							<div class="flex min-h-11 items-center gap-3 pr-3 sm:pr-4">
								<button
									type="button"
									class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2.5 pl-3 text-left hover:bg-muted/40 sm:pl-4"
									aria-expanded={expanded}
									aria-controls="panel_{mode}_group_{fullGroup.value}_options"
									onclick={() => toggleGroup(fullGroup.value)}
								>
									<ChevronDownIcon
										class="size-4 shrink-0 text-muted-foreground transition-transform {expanded
											? ''
											: '-rotate-90'}"
									/>
									<span class="truncate text-sm font-bold">{fullGroup.label}</span>
									<span
										class="shrink-0 text-[11px] tabular-nums {selection.count > 0
											? 'font-semibold text-primary'
											: 'text-muted-foreground'}"
									>
										{selection.count}/{fullGroup.options.length}
									</span>
								</button>
								<Checkbox
									aria-label="{m.compare_select_group()}: {fullGroup.label}"
									checked={selection.all}
									indeterminate={selection.partial}
									onCheckedChange={() =>
										onToggleGroup(
											fullGroup.options.map((option) => option.value),
											!selection.all
										)}
								/>
							</div>
							{#if expanded}
								<div
									id="panel_{mode}_group_{fullGroup.value}_options"
									class="grid gap-x-3 px-2 pb-2 sm:grid-cols-2 sm:px-3 xl:grid-cols-3"
								>
									{#each visibleGroup.options as option (option.value)}
										<div class="flex min-h-10 items-center rounded-lg px-1.5 hover:bg-muted/60">
											<Checkbox
												id="panel_{mode}_{option.value}"
												checked={selected.includes(option.value)}
												onCheckedChange={() => onToggle(option.value)}
											/>
											<Label
												for="panel_{mode}_{option.value}"
												class="min-w-0 flex-1 cursor-pointer py-2 pl-2"
											>
												<span class="block text-sm font-medium">{option.label}</span>
												{#if option.metadata}
													<span class="block text-[10px] text-muted-foreground">
														{option.metadata}
													</span>
												{/if}
											</Label>
										</div>
									{/each}
								</div>
							{/if}
						</section>
					{/each}
				</div>
			{:else}
				<div class="px-4 py-10 text-center text-sm text-muted-foreground">
					{m.compare_no_matching_options()}
				</div>
			{/if}

			{#if mode === 'variables' && onRestoreDefaults}
				<div class="border-t border-border bg-muted/20 px-3 py-3 sm:px-4">
					<button
						type="button"
						class="min-h-9 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
						onclick={onRestoreDefaults}
					>
						{m.compare_restore_defaults()}
					</button>
				</div>
			{/if}
		</div>
	{/if}
</div>
