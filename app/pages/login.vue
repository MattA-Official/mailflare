<script setup lang="ts">
// Password, passkey and second-factor sign-in. `?add=1` signs in another account alongside the
// current one. Ported from legacy/src/app/(auth)/login.
import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, WebAuthnAbortService } from '@simplewebauthn/browser'
import { authErrorText } from '#lib/auth/error-messages'
import { readOidcReason } from '#lib/auth/oidc/reasons'
import { isPasskeyCancellation } from '#lib/auth/webauthn/browser-errors'
import {
  finishPasskeyLogin,
  getSetupStatus,
  requestPasskeyLoginOptions,
  startPasskeyAutofill,
  submitLogin,
  submitMfaCode,
  submitOidcTicket,
  submitPasskeyLogin,
  submitPasskeyMfa,
} from '~/utils/auth/flows'
import type { LoginResult } from '~/types/auth/flows'
import { safeLoginNext } from '~/utils/auth/next'

definePageMeta({
  layout: false,
  auth: { mode: 'public' },
  middleware: [
    async (to) => {
      // Upstream's server page: no admin yet means first-run setup; a signed-in user goes to their landing page
      // unless they are adding another account.
      const status = await getSetupStatus().catch(() => null)
      if (status?.hasAdminAccount === false) return navigateTo('/setup', { replace: true })
      if (to.query.add === '1') return
      const info = await fetchSessionInfo({ fresh: true })
      const next = safeLoginNext(to.query.next)
      if (info?.status === 200) return next ? navigateTo(next, { replace: true, external: true }) : navigateTo(landingOf(info), { replace: true })
    },
  ],
})

const { t } = useLanguage()
const route = useRoute()
const adding = computed(() => route.query.add === '1')

const OIDC_FRAGMENT_PATTERN = /(?:^#|&)oidc=([^&]*)/
// What the callback issues: "oit_" and a URL-safe nanoid, within the 8 to 200 characters /complete accepts.
const OIDC_TICKET_PATTERN = /^[A-Za-z0-9_-]{8,200}$/

// Upstream's server page passes these in; the SPA reads them from the setup status.
const { data: ssoStatus } = await useAsyncData('login-sso-status', () => getSetupStatus().catch(() => null))
// Not while adding an account: the callback returns to the fixed /login, which a signed-in browser leaves.
const oidcLabel = computed(() => (adding.value ? null : ssoStatus.value?.oidcLabel ?? null))
const passwordLogin = computed(() => ssoStatus.value?.passwordLogin !== false)

const form = reactive({ email: '', password: '', turnstileToken: '' })
const oidcReason = readOidcReason(route.query.reason)
const error = ref<string | null>(route.query.error === 'oidc' && oidcLabel.value
  ? (oidcReason ? t(`oidc.reason.${oidcReason}`, { label: oidcLabel.value }) : authErrorText('oidc_failed', t, 'auth.loginFailed'))
  : null)
const loading = ref(false)
const turnstile = useTemplateRef<{ reset: () => void }>('turnstile')
// Set once the password is accepted for an account with a second factor.
const challengeToken = ref<string | null>(null)
const methods = ref<string[]>([])
const code = ref('')
let running = false
let unmounted = false

async function finish(data: LoginResult) {
  clearCurrentUserCache()
  const next = safeLoginNext(route.query.next)
  if (next) return void window.location.replace(next)
  await navigateTo(data.redirect ?? landingOf(await fetchSessionInfo({ fresh: true })), { replace: true })
}

function resetChallenge() {
  challengeToken.value = null
  methods.value = []
  code.value = ''
}

// The single sign-on callback hands a one-time ticket over in the URL fragment. With single sign-on
// off the fragment means nothing and stays. Otherwise it leaves the address bar before its value is
// checked, and a value that is not a ticket fails without a request.
onMounted(async () => {
  if (!oidcLabel.value) return
  const match = OIDC_FRAGMENT_PATTERN.exec(window.location.hash)
  if (!match) return
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  const ticket = match[1] ?? ''
  if (!OIDC_TICKET_PATTERN.test(ticket)) {
    error.value = authErrorText('oidc_failed', t, 'auth.loginFailed')
    return
  }
  running = true
  loading.value = true
  try {
    const { ok, data } = await submitOidcTicket(ticket)
    if (!ok) {
      error.value = authErrorText(data.code, t, 'auth.loginFailed')
      return
    }
    await finish(data)
  } catch {
    error.value = t('auth.loginUnreachable')
  } finally {
    running = false
    if (!unmounted) loading.value = false
  }
})

// Offer saved passkeys through the browser's credential picker (conditional mediation). Without a
// password form there is no input to attach the autofill to.
onMounted(async () => {
  if (!passwordLogin.value || !browserSupportsWebAuthn()) return
  try {
    if (!(await browserSupportsWebAuthnAutofill())) return
    const options = await requestPasskeyLoginOptions()
    if (unmounted || !options.options || !options.ceremonyToken) return
    const response = await startPasskeyAutofill(options)
    if (unmounted || running) return
    running = true
    loading.value = true
    const { ok, data } = await finishPasskeyLogin(options, response)
    if (ok) await finish(data)
  } catch {
    // No credential chosen, a cancelled prompt or no autofill surface is not an error on page load.
  } finally {
    running = false
    if (!unmounted) loading.value = false
  }
})

onBeforeUnmount(() => {
  unmounted = true
  WebAuthnAbortService.cancelCeremony()
})

async function onPasskey() {
  if (!browserSupportsWebAuthn()) {
    error.value = t('passkey.browserUnsupported')
    return
  }
  loading.value = true
  error.value = null
  try {
    const { ok, data } = await submitPasskeyLogin()
    if (!ok) {
      error.value = authErrorText(data.code, t, 'passkey.loginFailed')
      return
    }
    await finish(data)
  } catch (cause) {
    error.value = isPasskeyCancellation(cause) ? t('authError.passkeyCancelled') : t('authError.passkeyUnavailable')
  } finally {
    loading.value = false
  }
}

async function onPasskeyMfa() {
  if (!challengeToken.value) return
  loading.value = true
  error.value = null
  try {
    const { ok, data } = await submitPasskeyMfa(challengeToken.value)
    if (!ok) {
      if (data.code === 'passkey_expired') resetChallenge()
      error.value = authErrorText(data.code, t, 'passkey.loginFailed')
      return
    }
    await finish(data)
  } catch (cause) {
    error.value = isPasskeyCancellation(cause) ? t('authError.passkeyCancelled') : t('authError.passkeyUnavailable')
  } finally {
    loading.value = false
  }
}

async function onSubmit() {
  loading.value = true
  error.value = null
  try {
    const { ok, data } = await submitLogin({ email: form.email, password: form.password, turnstileToken: form.turnstileToken || undefined })
    if (!ok) {
      error.value = authErrorText(data.code, t, 'auth.loginFailed')
      turnstile.value?.reset()
      return
    }
    if (data.mfaRequired && data.challengeToken) {
      challengeToken.value = data.challengeToken
      methods.value = data.methods ?? []
      return
    }
    await finish(data)
  } catch (cause) {
    error.value = cause instanceof DOMException && cause.name === 'TimeoutError' ? t('auth.loginTimeout') : t('auth.loginUnreachable')
    turnstile.value?.reset()
  } finally {
    loading.value = false
  }
}

async function onSubmitCode() {
  if (!challengeToken.value) return
  loading.value = true
  error.value = null
  try {
    const { ok, data } = await submitMfaCode(challengeToken.value, code.value)
    if (!ok) {
      if (data.code === 'passkey_expired') resetChallenge()
      error.value = authErrorText(data.code, t, 'auth.codeMismatch')
      return
    }
    await finish(data)
  } catch {
    error.value = t('auth.loginUnreachable')
  } finally {
    loading.value = false
  }
}

function backToSignIn() {
  resetChallenge()
  error.value = null
}

// An empty method list means the server did not say, so keep the code field: it is the only
// method that can still work.
const hasCodeMethods = computed(() => methods.value.length === 0 || methods.value.includes('totp') || methods.value.includes('recovery'))
const canUsePasskey = computed(() => methods.value.includes('passkey'))
const mfaDescription = computed(() => {
  if (canUsePasskey.value) return hasCodeMethods.value ? t('auth.mfaPasskeyOrCodeDescription') : t('auth.mfaPasskeyDescription')
  return methods.value.length === 0 || methods.value.includes('recovery') ? t('auth.mfaDescription') : t('auth.mfaCodeDescription')
})
const codeLabel = computed(() => (methods.value.includes('recovery') ? t('auth.codeOrRecovery') : t('auth.codeLabel')))
</script>

<template>
  <AuthShell v-if="challengeToken" icon="i-lucide-shield-check" :title="t('auth.mfaTitle')" :description="mfaDescription">
    <form class="space-y-5" @submit.prevent="onSubmitCode">
      <div v-if="canUsePasskey" class="space-y-4">
        <UButton block size="xl" icon="i-lucide-key-round" :disabled="loading" :label="t('passkey.usePasskey')" @click="onPasskeyMfa" />
        <USeparator v-if="hasCodeMethods" :label="t('passkey.orCode')" />
      </div>
      <template v-if="hasCodeMethods">
        <UFormField :label="codeLabel" name="code" required>
          <UInput
            v-model="code"
            name="code"
            inputmode="text"
            autocomplete="one-time-code"
            autocapitalize="none"
            autocorrect="off"
            :spellcheck="false"
            autofocus
            required
            size="xl"
            :placeholder="t('auth.codePlaceholder')"
            :aria-invalid="error ? true : undefined"
          />
        </UFormField>
        <UButton type="submit" block size="xl" :loading="loading" :label="loading ? t('auth.verifying') : t('auth.verify')" />
      </template>
      <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
      <p v-if="!hasCodeMethods" class="text-xs leading-5 text-muted">{{ t('passkey.lostAllHint') }}</p>
      <UButton block variant="link" color="neutral" :label="t('auth.backToSignIn')" @click="backToSignIn" />
    </form>
  </AuthShell>

  <AuthShell
    v-else
    icon="i-lucide-mail"
    :title="adding ? t('auth.addAnother') : t('auth.signIn')"
    :description="adding ? t('auth.addDescription') : t('auth.signInDescription')"
  >
    <form method="post" class="space-y-5" @submit.prevent="onSubmit">
      <template v-if="passwordLogin">
      <UFormField :label="t('auth.email')" name="email" required>
        <UInput
          v-model="form.email"
          name="email"
          type="email"
          autocomplete="username webauthn"
          required
          size="xl"
          :aria-invalid="error ? true : undefined"
        />
      </UFormField>
      <UFormField :label="t('auth.password')" name="password" required>
        <template #hint>
          <ULink to="/forgot-password" class="text-xs font-medium text-primary hover:underline">{{ t('auth.forgotPassword') }}</ULink>
        </template>
        <UInput
          v-model="form.password"
          name="password"
          type="password"
          autocomplete="current-password"
          required
          size="xl"
          :aria-invalid="error ? true : undefined"
        />
      </UFormField>
      </template>
      <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
      <template v-if="passwordLogin">
        <AuthTurnstile ref="turnstile" v-model="form.turnstileToken" />
        <UButton type="submit" block size="xl" :loading="loading" :label="loading ? t('auth.signingIn') : t('auth.signIn')" />
        <USeparator :label="t('passkey.or')" />
      </template>
      <div class="space-y-2">
        <!-- A plain link on purpose: the start route answers with a redirect to the provider. -->
        <UButton
          v-if="oidcLabel"
          href="/api/auth/oidc/start"
          external
          block
          size="xl"
          variant="outline"
          color="neutral"
          icon="i-lucide-cloud"
          :disabled="loading"
          :label="t('auth.continueWith', { label: oidcLabel })"
        />
        <UButton block size="xl" variant="outline" color="neutral" icon="i-lucide-key-round" :disabled="loading" :label="t('passkey.signIn')" @click="onPasskey" />
      </div>
      <UCollapsible class="text-center">
        <UButton color="neutral" variant="link" size="xs" :label="t('passkey.cantUse')" class="underline underline-offset-2" />
        <template #content>
          <UAlert color="neutral" variant="soft" :description="t('passkey.lostAllHint')" class="mt-2 text-left" />
        </template>
      </UCollapsible>
    </form>
  </AuthShell>
</template>
