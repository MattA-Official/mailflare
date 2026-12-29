import type { IncomingMailAdapter } from "@mailflare/plugin-sdk/mail";
import type { BatchBudget } from "#lib/deliverability/ingest";
import type { InboundQueueMessage } from "#lib/email/inbound";
import type { IntakeActions, IntakeInput, IntakeResult } from "#lib/email/intake-types";

/** What the Email app offers as `mail.incoming.v1`. (fork) No `intakeProvider`: mail providers are not plugins here. */
export type IncomingMailServiceV1 = {
	handle(env: CloudflareEnv, message: IncomingMailAdapter): Promise<void>;
	intake(env: CloudflareEnv, input: IntakeInput, actions: IntakeActions): Promise<IntakeResult>;
	process(env: CloudflareEnv, payload: InboundQueueMessage, options?: { reportBudget?: BatchBudget }): Promise<void>;
};
