import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts";
import { connectionAtomRuntime } from "../connection/runtime";

export const fusionObserverSnapshot = createEnvironmentRpcSubscriptionAtomFamily(
  connectionAtomRuntime,
  {
    label: "environment-data:fusion-observer:snapshot",
    tag: WS_METHODS.fusionObserverSubscribe,
    idleTtlMs: 0,
  },
);

export const setFusionObserverEnabled = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:fusion-observer:set-enabled",
  tag: WS_METHODS.fusionObserverSetEnabled,
  concurrency: {
    mode: "serial",
    key: ({ environmentId, input }) => JSON.stringify([environmentId, input.threadId]),
  },
});
