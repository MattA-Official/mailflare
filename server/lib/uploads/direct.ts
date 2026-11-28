export { MAX_UPLOAD_BYTES } from "./constants";

/**
 * Upstream sends large request bodies through presigned storage URLs on Vercel. The fork runs on Workers
 * only, where every body is posted to the Worker, so direct uploads are never enabled and requests pass
 * through unchanged. The exports keep upstream's call sites as they are.
 */
export function directUploadsEnabled(_env: CloudflareEnv): boolean {
	return false;
}

/** The request unchanged: off Vercel no request names an upload. */
export async function resolveUploadedRequest(_env: CloudflareEnv, request: Request, _owner: string, _maxBytes: number): Promise<Request> {
	return request;
}
