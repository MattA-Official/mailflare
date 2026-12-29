/** One row of Settings -> Rules, which lists domain rules and the selected inbox's rules in one table (upstream's rules-table.tsx). */
export type RuleRow = {
  key: string
  icon: string
  name: string
  detail?: string
  when: string
  action: string
  disabled?: boolean
  enabled?: boolean
  /** Domain rules only; inbox rules have no switch. */
  onToggle?: () => void
  onEdit: () => void
  onDelete: () => void
}
