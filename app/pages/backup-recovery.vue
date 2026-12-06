<script setup lang="ts">
// Ported from legacy/src/app/(auth)/backup-recovery. Upstream's page is server-rendered and 404s unless
// BACKUP_RECOVERY_SECRET is set; this SPA page asks the recover endpoint instead. Upstream's strings are not in
// the locale catalogues, so they are kept as written.
definePageMeta({ layout: false, auth: { mode: 'public' } })

const route = useRoute()
const result = computed(() => typeof route.query.result === 'string' ? route.query.result : undefined)
const { data: available, pending } = await useAsyncData('backup-recovery-available', async () => {
  const response = await fetch('/api/backups/recover', { cache: 'no-store' }).catch(() => null)
  return response?.status === 204
})
</script>

<template>
  <AuthShell v-if="!pending && !available" icon="i-lucide-database-backup" title="Recover a failed restore" description="Recovery is unavailable or the secret is incorrect." />

  <AuthShell v-else icon="i-lucide-database-backup" title="Recover a failed restore" :description="result === 'recovered' ? undefined : 'Recover the safety copy made just before the failed restore.'">
    <template v-if="result === 'recovered'">
      <p role="status" class="text-sm text-highlighted">
        Recovery completed. Remove the recovery secret from your environment.
      </p>
      <UButton to="/login" label="Return to sign in" />
    </template>
    <form v-else action="/api/backups/recover" method="post" class="space-y-5">
      <UAlert v-if="result === 'unavailable'" role="alert" color="error" variant="subtle" title="Recovery is unavailable or the secret is incorrect." />
      <UAlert v-if="result === 'failed'" role="alert" color="error" variant="subtle" title="Recovery failed. Check the server logs before trying again." />
      <UFormField label="Recovery secret" name="secret" required>
        <UInput id="backup-recovery-secret" name="secret" type="password" autocomplete="off" :minlength="32" :maxlength="256" required size="xl" class="w-full" />
      </UFormField>
      <UButton type="submit" block size="xl" label="Restore safety copy" />
    </form>
  </AuthShell>
</template>
