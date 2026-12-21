<script setup lang="ts">
// Where a single sign-on setup link lands: the account is linked to the provider's identity, then
// signed in. Ported from upstream src/app/(auth)/sso-setup.
import { getSetupStatus } from '~/utils/auth/flows'
import { SETUP_TOKEN_PATTERN, startSsoSetup } from '~/utils/auth/sso-setup'

definePageMeta({ layout: false, auth: { mode: 'public' } })

const { t } = useLanguage()
const status = await getSetupStatus().catch(() => null)
const label = status?.oidcLabel ?? null
if (!label) throw createError({ statusCode: 404, statusMessage: 'Not Found', fatal: true })
useHead({ title: t('oidc.setup.title', { label }) })

// null until the fragment is read, '' when it holds no token.
const token = ref<string | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)

// The token travels in the fragment; it leaves the address bar before anything else happens.
onMounted(() => {
  const value = window.location.hash.replace(/^#/, '')
  if (value) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  token.value = SETUP_TOKEN_PATTERN.test(value) ? value : ''
})

async function onContinue() {
  if (!token.value || loading.value) return
  loading.value = true
  error.value = null
  const result = await startSsoSetup(token.value)
  if (result.ok) {
    window.location.assign(result.url)
    return
  }
  error.value = result.invalid ? t('oidc.setup.invalid') : t('oidc.setup.failed', { label })
  loading.value = false
}
</script>

<template>
  <AuthShell icon="i-lucide-cloud" :title="t('oidc.setup.title', { label })" :description="t('oidc.setup.description', { label })">
    <div class="space-y-5">
      <UAlert v-if="error || token === ''" role="alert" color="error" variant="subtle" :title="error ?? t('oidc.setup.invalid')" />
      <UButton
        block
        size="xl"
        icon="i-lucide-cloud"
        :loading="loading"
        :disabled="loading || !token"
        :label="t('auth.continueWith', { label })"
        @click="onContinue"
      />
    </div>
  </AuthShell>
</template>
