// Ported from legacy/src/app/(admin)/accounts/types.d.ts and accounts/[id]/types.d.ts.
export interface AccountDomain {
  id: string
  hostname: string
  status?: string
}

export interface AccountAliasDraft {
  id: string
  domainId: string
  localPart: string
}

export interface Account {
  id: string
  email: string
  name: string
  resetEmail: string | null
  role: 'admin' | 'user'
  isPrimaryAdmin?: boolean
  disabled?: boolean
  hasAvatar?: boolean
  canManageMailboxes?: boolean
  canManageDomains?: boolean
  canManageUsers?: boolean
  calendarEnabled?: boolean
  driveEnabled?: boolean
  createdAt: string
  lastSignInAt?: string | null
  deletedAt?: string | null
  mailboxId?: string | null
  localPart?: string | null
  hostname?: string | null
  /** Fork-only: hostnames of the domains this account owns. */
  ownedDomains?: string[]
}

/** How a new account's person gets in: a mailed setup link, a link to pass on, or an error making one. */
export interface AccountSetupOutcome {
  emailed?: boolean
  link?: string
  error?: string
}

export interface AccountResponse {
  accounts?: Account[]
  account?: Account
  /** Password sign-in is off and single sign-on is on: new accounts start with a setup link. */
  ssoSetup?: boolean
  setup?: AccountSetupOutcome
  error?: string
}

export interface ManagedAccount {
  id: string
  email: string
  name: string
  role: 'admin' | 'user'
  isPrimaryAdmin: boolean
  disabled: boolean
  canManageMailboxes: boolean
  canManageDomains: boolean
  canManageUsers: boolean
  calendarEnabled: boolean
  driveEnabled: boolean
  forwardingEmail: string | null
  canForwardEmail: boolean
  hasAvatar: boolean
  /** False for a passkey-only account, which cannot be given a password here. */
  passwordSet: boolean
  /** Whether the signed-in admin may modify this account. */
  editable: boolean
  /** Whether the signed-in admin may change this account's role. */
  canChangeRole: boolean
  /** Whether the signed-in admin may hand the primary role to this account. */
  canTransferPrimary: boolean
  /** Only ever set client-side when an admin types a new password; never returned by the API. */
  newPassword?: string
}

export interface ManagedMailbox {
  id: string
  localPart: string
  displayName: string | null
  domainId: string
  hostname: string
}

export interface ManagedDomain { id: string, hostname: string }

export interface TransferCandidate {
  id: string
  email: string
  name: string
  hasAvatar: boolean
  disabled: boolean
}

/** One row of the bulk create table. Ported from types.d.ts. */
export interface BulkAccountDraft {
  id: string
  name: string
  username: string
  domainId: string
  password: string
  resetEmail: string
  /** Why the server refused this row, shown under it. */
  error?: string
}
