<script lang="ts">
	import HistoryIcon from '@lucide/svelte/icons/history';
	import InfoIcon from '@lucide/svelte/icons/info';
	import LayersIcon from '@lucide/svelte/icons/layers';
	import MessageSquarePlusIcon from '@lucide/svelte/icons/message-square-plus';
	import TrendingUpIcon from '@lucide/svelte/icons/trending-up';

	import { page } from '$app/state';

	import { storedLocation } from '#lib/stores/settings.js';

	import { buildLocationRoute } from '#lib/utils/location.js';

	import { FEEDBACK_URL } from '#lib/feedback.js';
	import { href, routePath } from '#lib/i18n.js';
	import * as m from '#lib/paraglide/messages.js';

	import { soundingIconPaths } from './sounding-icon';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	let currentPath = $derived(routePath(page.url.pathname));
	let locationRoute = $derived(buildLocationRoute($storedLocation));

	const links = [
		{
			title: m.nav_previous_runs,
			path: '/weather/previous-runs',
			href: () => href('/weather/previous-runs/[location]', { location: locationRoute }),
			icon: LayersIcon
		},
		{
			title: m.nav_seasonal,
			path: '/weather/seasonal',
			href: () => href('/weather/seasonal/[location]', { location: locationRoute }),
			icon: TrendingUpIcon
		},
		{
			title: m.nav_historical,
			path: '/weather/historical',
			href: () => href('/weather/historical/[location]', { location: locationRoute }),
			icon: HistoryIcon
		},
		{
			title: m.sounding_title,
			path: '/weather/soundings',
			href: () => href('/weather/soundings/[location]', { location: locationRoute }),
			iconPaths: soundingIconPaths
		},
		{
			title: m.legal_about,
			path: '/about',
			href: () => href('/about'),
			icon: InfoIcon
		}
	];

	const isActive = (path: string) => currentPath === path || currentPath.startsWith(`${path}/`);
</script>

<div class="min-h-0 overflow-y-auto bg-sidebar">
	<nav class="space-y-1 px-2 py-3" aria-label={m.nav_more()}>
		{#each links as link (link.path)}
			{@const active = isActive(link.path)}
			<a
				href={link.href()}
				class="relative flex items-center rounded-md px-2.5 py-2 text-sm font-medium text-sidebar-foreground opacity-70 transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:opacity-100 {active
					? 'bg-sidebar-accent text-sidebar-primary! opacity-100! font-semibold! nav-active'
					: ''}"
				onclick={onClose}
				aria-current={active ? 'page' : undefined}
			>
				{#if link.iconPaths}
					<svg
						class="h-4.5 w-5 shrink-0"
						fill="none"
						stroke="currentColor"
						viewBox="0 0 24 24"
						stroke-width="1.75"
						aria-hidden="true"
					>
						{#each link.iconPaths as d (d)}<path
								stroke-linecap="round"
								stroke-linejoin="round"
								{d}
							/>{/each}
					</svg>
				{:else}
					<link.icon class="h-4.5 w-5 shrink-0" strokeWidth={1.75} />
				{/if}
				<span class="ml-2.5">{link.title()}</span>
			</a>
		{/each}
		<!-- leaves the app for GitHub, so it is never the current page -->
		<a
			href={FEEDBACK_URL}
			target="_blank"
			rel="noopener noreferrer"
			class="relative flex items-center rounded-md px-2.5 py-2 text-sm font-medium text-sidebar-foreground opacity-70 transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:opacity-100"
			onclick={onClose}
		>
			<MessageSquarePlusIcon class="h-4.5 w-5 shrink-0" strokeWidth={1.75} />
			<span class="ml-2.5">{m.feedback_title()}</span>
		</a>
	</nav>

	<nav
		aria-label={m.legal_nav()}
		class="flex flex-wrap gap-x-3 gap-y-1 border-t border-sidebar-border px-4 py-3 text-[11px] text-sidebar-foreground/70"
	>
		<a
			class="hover:text-sidebar-foreground hover:underline"
			href={href('/legal/imprint')}
			onclick={onClose}
		>
			{m.legal_imprint()}
		</a>
		<a
			class="hover:text-sidebar-foreground hover:underline"
			href={href('/legal/privacy')}
			onclick={onClose}
		>
			{m.legal_privacy()}
		</a>
		<a
			class="hover:text-sidebar-foreground hover:underline"
			href="https://github.com/open-meteo/drizz.li"
			target="_blank"
			rel="noopener noreferrer"
			onclick={onClose}
		>
			{m.oss_github()}
		</a>
	</nav>
</div>

<style>
	.nav-active::before {
		content: '';
		position: absolute;
		left: 0;
		top: 50%;
		transform: translateY(-50%);
		width: 3px;
		height: 60%;
		border-radius: 0 3px 3px 0;
		background: var(--sidebar-primary);
	}
</style>
