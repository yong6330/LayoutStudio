<script lang="ts">
  import { asset } from '$app/paths';

  interface Props {
    variant?: 'auto' | 'light' | 'dark';
    className?: string;
    alt?: string;
  }

  let { variant = 'auto', className = '', alt = 'ONESTUDIO' }: Props = $props();
</script>

<span class="ls-logo-wrap {className}">
  {#if variant === 'light'}
    <img src={asset('assets/onestudio-logo.svg')} {alt} class="ls-logo-img" />
  {:else if variant === 'dark'}
    <img src={asset('assets/onestudio-logo-light.svg')} {alt} class="ls-logo-img" />
  {:else}
    <img src={asset('assets/onestudio-logo.svg')} {alt} class="ls-logo-img ls-logo-light" />
    <img src={asset('assets/onestudio-logo-light.svg')} {alt} class="ls-logo-img ls-logo-dark" />
  {/if}
</span>
