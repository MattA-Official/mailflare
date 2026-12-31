import { describe, expect, it } from 'vitest'
import { auditTableRecords } from '../../../app/utils/admin/email/dns-records'

// Upstream 7552904: a record public DNS has not seen yet but the Cloudflare zone holds is pending, not missing.
describe('audit rows for records public DNS has not seen', () => {
  const check = { record: 'dmarc' as const, label: 'DMARC', name: '_dmarc.example.com', status: 'missing' as const, found: [] }
  it('marks a record that is in the zone as pending', () => {
    expect(auditTableRecords({ ...check, inZone: true }, [], 'example.com')[0]?.status).toBe('pending')
  })
  it('keeps a record that is not in the zone missing', () => {
    expect(auditTableRecords({ ...check, inZone: false }, [], 'example.com')[0]?.status).toBe('missing')
    expect(auditTableRecords(check, [], 'example.com')[0]?.status).toBe('missing')
  })
})
