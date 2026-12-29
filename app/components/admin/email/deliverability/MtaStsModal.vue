<script setup lang="ts">
// Enforce can make other servers refuse to deliver, so it needs an explicit acknowledgement; turning off
// explains the removal period. Ported from upstream's MtaStsDialog.tsx.
const props = defineProps<{ kind: 'enforce' | 'off', days: number, busy: boolean, error: string | null }>()
const emit = defineEmits<{ confirm: [acknowledged: boolean], close: [] }>()
const { t } = useLanguage()
const acknowledged = ref(false)
const open = computed({
  get: () => true,
  set: (value: boolean) => {
    if (!value && !props.busy) emit('close')
  },
})
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t(kind === 'enforce' ? 'mtasts.dialog.enforce.title' : 'mtasts.dialog.off.title')"
    :description="kind === 'enforce' ? t('mtasts.dialog.enforce.body') : t('mtasts.dialog.off.body', { days })"
    :dismissible="!busy"
  >
    <template v-if="kind === 'enforce' || error" #body>
      <UCheckbox v-if="kind === 'enforce'" v-model="acknowledged" :label="t('mtasts.dialog.enforce.ack')" />
      <UAlert v-if="error" class="mt-3" role="alert" color="error" variant="subtle" :title="error" />
    </template>
    <template #footer>
      <UButton color="neutral" variant="outline" :disabled="busy" :label="t('dmarc.preview.cancel')" @click="emit('close')" />
      <UButton :color="kind === 'enforce' ? 'primary' : 'error'" :disabled="kind === 'enforce' && !acknowledged" :loading="busy" :label="t('mtasts.dialog.confirm')" @click="emit('confirm', acknowledged)" />
    </template>
  </UModal>
</template>
