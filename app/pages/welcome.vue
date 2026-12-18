<script setup lang="ts">
// The system landing page for an account that can open no app. Ported from upstream's src/app/welcome/page.tsx
// and welcome-sign-out.tsx (0.6.0).
import { logoutClientSession } from '~/utils/auth/accounts'

definePageMeta({
  layout: 'auth',
  middleware: [
    async () => {
      // If an app became available since, go there instead of showing this page.
      const info = await fetchSessionInfo({ fresh: true })
      if (info?.status === 200 && info.landing && info.landing !== '/welcome') return navigateTo(info.landing, { replace: true })
    },
  ],
})

const { t } = useLanguage()
const user = useCurrentUser()
useHead({ title: () => t('welcome.title') })

const signingOut = ref(false)

async function signOut() {
  signingOut.value = true
  const switched = await logoutClientSession()
  window.location.assign(switched ? '/' : '/login')
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-col gap-1">
      <h1 class="text-lg font-semibold text-highlighted">
        {{ t('welcome.title') }}
      </h1>
      <p class="text-sm text-muted">
        {{ t('welcome.description', { email: user?.email ?? '' }) }}
      </p>
    </div>
    <div class="flex justify-end">
      <UButton color="neutral" variant="outline" :label="t('welcome.signOut')" :loading="signingOut" @click="signOut" />
    </div>
  </div>
</template>
