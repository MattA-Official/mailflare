<script setup lang="ts">
// Blocked addresses: search, block by hand, confirm and unblock. Ported from upstream's SuppressionList.tsx.
import type { SuppressionPage } from '~/types/admin/email/deliverability'
import { confirmDestructive } from '~/utils/confirm-dialog'
import { apiErrorMessage } from '~/utils/auth-client'
import { PAGE_SIZE, addSuppression, confirmSuppression, deleteSuppression, fetchSuppressions, isOlderServer } from '~/utils/admin/email/deliverability'

const props = defineProps<{ domainId: string }>()
const { t } = useLanguage()

const query = ref('')
const pageNumber = ref(1)
const page = ref<SuppressionPage | null>(null)
const adding = ref(false)
const email = ref('')
const error = ref<string | null>(null)
const offset = computed(() => (pageNumber.value - 1) * PAGE_SIZE)

async function load() {
  error.value = null
  try {
    page.value = await fetchSuppressions(props.domainId, { q: query.value, offset: offset.value })
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('deliverability.loadFailed'))
  }
}

// Typing waits a moment so every keystroke is not a request; paging reloads straight away.
let timer: ReturnType<typeof setTimeout> | undefined
watch(query, () => {
  pageNumber.value = 1
  clearTimeout(timer)
  timer = setTimeout(() => void load(), 250)
})
watch(pageNumber, () => void load())
onMounted(load)
onBeforeUnmount(() => clearTimeout(timer))

async function run(action: () => Promise<void>, failure: string) {
  error.value = null
  try {
    await action()
    await load()
  } catch (cause) {
    error.value = isOlderServer(cause) ? t('deliverability.simple.update') : apiErrorMessage(cause, failure)
  }
}

async function remove(id: string, address: string) {
  if (!(await confirmDestructive({ message: t('deliverability.removeConfirm', { email: address }), confirmLabel: t('deliverability.simple.blocked.unblock') }))) return
  await run(() => deleteSuppression(props.domainId, id), t('deliverability.removeFailed'))
}

function add() {
  void run(async () => {
    await addSuppression(props.domainId, email.value.trim())
    email.value = ''
    adding.value = false
  }, t('deliverability.simple.blocked.addFailed'))
}

const total = computed(() => page.value?.total ?? 0)
</script>

<template>
  <UCard>
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-base font-semibold text-highlighted">
        {{ t('deliverability.simple.blocked.title') }}
      </h2>
      <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-plus" :aria-expanded="adding" :label="t('deliverability.simple.blocked.add')" @click="adding = !adding" />
    </div>
    <form v-if="adding" class="mt-3 flex gap-2" @submit.prevent="add">
      <UInput v-model="email" type="email" required autofocus :aria-label="t('deliverability.col.address')" :placeholder="t('deliverability.col.address')" />
      <UButton type="submit" size="sm" :label="t('deliverability.simple.blocked.block')" />
    </form>
    <UInput
      v-if="total > PAGE_SIZE || query"
      v-model="query"
      class="mt-3"
      type="search"
      icon="i-lucide-search"
      :aria-label="t('deliverability.search')"
      :placeholder="t('deliverability.search')"
    />
    <UAlert v-if="error" class="mt-3" role="alert" color="error" variant="subtle" :title="error" />
    <p v-if="!page && !error" role="status" class="mt-3 text-sm text-muted">
      {{ t('deliverability.loading') }}
    </p>
    <p v-else-if="page && !page.items.length" class="mt-3 text-sm text-muted">
      {{ t('deliverability.simple.blocked.empty') }}
    </p>
    <ul v-if="page?.items.length" class="mt-2 divide-y divide-default">
      <li v-for="row in page.items" :key="row.id" class="flex flex-wrap items-center gap-3 py-2 text-sm">
        <span class="min-w-0 flex-1 break-all" :title="row.detail ?? undefined">{{ row.email }}</span>
        <span class="text-muted">{{ t(`deliverability.simple.reason.${row.reason}`) }}</span>
        <template v-if="!row.confirmed">
          <UBadge color="warning" variant="soft" :title="t('deliverability.unconfirmedHint')" :label="t('deliverability.unconfirmed')" />
          <UButton
            color="neutral"
            variant="outline"
            size="sm"
            :label="t('deliverability.confirm')"
            :aria-label="`${t('deliverability.confirm')} ${row.email}`"
            @click="run(() => confirmSuppression(domainId, row.id), t('deliverability.confirmFailed'))"
          />
        </template>
        <UButton
          color="neutral"
          variant="outline"
          size="sm"
          :label="t('deliverability.simple.blocked.unblock')"
          :aria-label="`${t('deliverability.simple.blocked.unblock')} ${row.email}`"
          @click="remove(row.id, row.email)"
        />
      </li>
    </ul>
    <div v-if="page && total > PAGE_SIZE" class="mt-3 flex items-center justify-end gap-3 text-sm text-muted">
      <span>{{ t('deliverability.showing', { from: offset + 1, to: Math.min(offset + PAGE_SIZE, total), total }) }}</span>
      <UPagination v-model:page="pageNumber" :total="total" :items-per-page="PAGE_SIZE" size="sm" />
    </div>
  </UCard>
</template>
