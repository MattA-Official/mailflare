// Kept apart from drive-upload.ts so server/lib/import (typechecked without the app's auto-imports) can use it.
/** Where an upload's bytes come from: a picked File, or an entry read out of a zip. Parts are asked for in increasing order. */
export type DriveUploadSource = {
  name: string
  size: number
  type: string
  /** Same name, size and fingerprint in the same folder continues an interrupted upload. */
  fingerprint: string
  readPart(index: number, partSize: number): Promise<Blob>
  /** Called after the last part and before the upload is completed; a throw discards the upload on the server. */
  verify?(): Promise<void>
}
