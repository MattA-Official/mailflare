<script setup lang="ts">
// The spam filter's settings are SpamLite's admin page now, as upstream moved them (2f80be0); old links land there.
definePageMeta({ middleware: () => navigateTo('/admin/plugins/email-spamlite', { replace: true }) })
</script>

<template>
  <div />
</template>
