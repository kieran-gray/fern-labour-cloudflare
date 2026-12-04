import type { D1Migration } from "@cloudflare/vitest-pool-workers/config";
import type { D1Database, DurableObjectNamespace } from "@cloudflare/workers-types";

declare module "cloudflare:test" {
  interface ProvidedEnv {
    READ_MODEL_DB: D1Database;
    LABOUR_CIRCLE: DurableObjectNamespace;
    TEST_MIGRATIONS: D1Migration[];
  }
}
