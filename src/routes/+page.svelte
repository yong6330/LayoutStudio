<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { t } from '$lib/i18n';
  import { isEmbedded } from '$lib/embed/session';
  import StartDashboard from '$lib/layoutstudio/components/StartDashboard.svelte';

  let embeddedFrame = $state(false);

  onMount(() => {
    if (isEmbedded()) {
      embeddedFrame = true;
      void goto(resolve('/editor?embed=1'), { replaceState: true });
    }
  });
</script>

{#if embeddedFrame}
  <div role="status" class="fixed inset-0 z-[200] flex items-center justify-center bg-white text-gray-400 dark:bg-slate-900">
    {$t('embed.waiting')}
  </div>
{:else}
  <StartDashboard />
{/if}
