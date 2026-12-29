// What both Deliverability pages share: the domains, the settings, and the chosen domain and period,
// kept in the address when moving between them. Ported from upstream's DeliverabilityPickers.tsx.
import type { DeliverabilitySettings, DmarcRange, DomainOption } from '~/types/admin/email/deliverability'
import { apiErrorMessage } from '~/utils/auth-client'
import { fetchDomains, fetchSettings } from '~/utils/admin/email/deliverability'

export function useDeliverability() {
  const { t } = useLanguage()
  const route = useRoute()
  const domains = ref<DomainOption[] | null>(null)
  const domainId = ref(typeof route.query.domain === 'string' ? route.query.domain : '')
  const initialDays = Number(route.query.days)
  const days = ref<DmarcRange>(initialDays === 7 || initialDays === 90 ? initialDays : 30)
  const settings = ref<DeliverabilitySettings | null>(null)
  const error = ref<string | null>(null)

  onMounted(async () => {
    try {
      const [list, loaded] = await Promise.all([fetchDomains(), fetchSettings()])
      domains.value = list
      if (!list.some(domain => domain.id === domainId.value)) domainId.value = list[0]?.id ?? ''
      settings.value = loaded
    } catch (cause) {
      error.value = apiErrorMessage(cause, t('deliverability.loadFailed'))
    }
  })

  const query = computed(() => ({ domain: domainId.value, days: String(days.value) }))
  return { domains, domainId, days, settings, error, query }
}
