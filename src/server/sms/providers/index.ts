// The provider adapters the super admin can choose from. "dev-log" sends nothing: it prints the
// SMS in the `npm run dev` terminal ([DEV] SMS …), for trying things without spending money;
// it is refused in production.
import type { ProviderAdapter } from "../adapter";
import { genericHttp } from "./generic-http";

const devLog: ProviderAdapter = {
  key: "dev-log",
  name: "Development: print in the terminal",
  defaultUrl: "",
  buildRequest: () => ({ url: "", method: "GET", headers: {} }),
  parseResponse: () => ({ ok: true, status: "SENT", externalId: null }),
};

export const PROVIDERS: readonly ProviderAdapter[] = [genericHttp, devLog];
export const PROVIDER_KEYS = PROVIDERS.map((p) => p.key);
export const providerFor = (key: string) => PROVIDERS.find((p) => p.key === key) ?? null;
