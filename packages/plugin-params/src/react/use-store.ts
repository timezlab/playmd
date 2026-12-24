"use client";
import type { BoundContent } from "@playmd/core";
import { createContext, useCallback, useSyncExternalStore } from "react";
import type { Parameter, ParameterValue } from "../declarations/parameter.js";
import type { ParamsStore, StoreKey } from "./params-store.js";

/** The store of the document around a block; undefined where no parameter is declared. */
export const StoreContext = createContext<ParamsStore | undefined>(undefined);

function useSubscription(store: ParamsStore | undefined, key: StoreKey) {
	return useCallback(
		(listener: () => void) => store?.subscribe(key, listener) ?? (() => {}),
		[store, key],
	);
}

/** What a block shows instead of its content at the defaults, once it differs. */
export function useResult(store: ParamsStore | undefined, id: number): BoundContent | undefined {
	return useSyncExternalStore(
		useSubscription(store, id),
		() => store?.resultOf(id),
		// The server's page shows the defaults, so the browser starts from them too.
		() => undefined,
	);
}

export function useValue(store: ParamsStore, parameter: Parameter): ParameterValue {
	return useSyncExternalStore(
		useSubscription(store, parameter.name),
		() => store.valueOf(parameter.name) ?? parameter.default,
		() => parameter.default,
	);
}
