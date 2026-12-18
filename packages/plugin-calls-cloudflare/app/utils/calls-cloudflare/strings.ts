// The provider's own strings (src/strings.json), by the current language with English as the fallback.
// Upstream's join and settings screens read them through the SDK's `translate`; the `call.*` keys are the fork's,
// for the call screens, whose words upstream writes inline.
import strings from '../../../src/strings.json'

type Catalogue = Record<string, Record<string, string>>

export function useCallStrings() {
  const { locale } = useLanguage()
  return (key: string, vars: Record<string, string | number> = {}): string => {
    const text = (strings as Catalogue)[locale.value]?.[key] ?? (strings as Catalogue).en?.[key] ?? key
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match))
  }
}
