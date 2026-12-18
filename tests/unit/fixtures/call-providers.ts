// Stands in for server/generated/plugins/generated-video.ts in tests: a provider that can be made to fail.
// Upstream's fixture (tests/fixtures/call-providers.ts) also lists the Jitsi provider, which the fork does not build.
import type { VideoProvider } from "@mailflare/plugin-sdk/video";

export const control = { fail: false, created: 0, cancelled: [] as string[] };

const flaky: VideoProvider = {
	provider: "flaky",
	name: "Flaky",
	env: [],
	ensureRoom: async (_host, request) => {
		if (control.fail) throw new Error("The provider is down");
		control.created += 1;
		return { providerRoomId: `room-${request.requestId}`, joinUrl: `https://video.test/${request.requestId}` };
	},
	cancelRoom: async (_host, room) => {
		control.cancelled.push(room.providerRoomId);
	},
};

const steady: VideoProvider = {
	provider: "steady",
	name: "Steady",
	env: [],
	ensureRoom: async (_host, request) => ({ providerRoomId: `steady-${request.requestId}`, joinUrl: `https://steady.test/${request.requestId}` }),
};

export const videoProviders: VideoProvider[] = [steady, flaky];
(globalThis as { __videoControl?: typeof control }).__videoControl = control;
