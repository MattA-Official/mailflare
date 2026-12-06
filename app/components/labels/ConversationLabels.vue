<script setup lang="ts">
// The labels on the open conversation, beside the subject. Ported from
// legacy/src/components/labels/conversation-labels.tsx.
import { useConversationLabels } from '~/utils/labels/client'

const props = defineProps<{ messageId: string }>()
const labels = useConversationLabels(() => props.messageId)
</script>

<template>
  <LabelsLabelChips :labels="labels" />
</template>
