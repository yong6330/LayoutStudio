<script lang="ts">
  import StartDashboard from '$lib/layoutstudio/components/StartDashboard.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>내 SPACE · LayoutStudio SPACE</title>
</svelte:head>

<StartDashboard initialUser={data.user} />
