import { z } from 'zod';

export const SyncModeSchema = z.enum(['api', 'scraper', 'manual']);
export type SyncMode = z.infer<typeof SyncModeSchema>;

export const PoolArchitectureSchema = z.enum([
  'shared-proportional',
  'partitioned-dual-pool',
  'flat-credit',
  'wholesale-membership',
  'payg',
  'unlimited-fair-use',
  'free-stealth',
]);
export type PoolArchitecture = z.infer<typeof PoolArchitectureSchema>;

export const StackingPolicySchema = z.enum(['allowed', 'silent', 'prohibited', 'unknown']);
export type StackingPolicyV2 = z.infer<typeof StackingPolicySchema>;

export const RollingWindowSchema = z.object({
  fiveHourFraction: z.number().nullable(),
  fiveHourUsd: z.number().nullable(),
  weeklyFraction: z.number().nullable(),
  weeklyUsd: z.number().nullable(),
  resetMode: z.enum(['rolling-from-first-use', 'fixed-utc', 'none']),
  paygOverflowExempt: z.boolean(),
});
export type RollingWindow = z.infer<typeof RollingWindowSchema>;

export const PeakScheduleSchema = z.object({
  days: z.array(z.string()),
  utcWindows: z.array(z.object({ start: z.string(), end: z.string() })),
  multiplier: z.number(),
});
export type PeakSchedule = z.infer<typeof PeakScheduleSchema>;

export const WholesaleDiscountSchema = z.object({
  modelId: z.string(),
  modelName: z.string(),
  discountPct: z.number(),
  memberInput: z.number(),
  memberOutput: z.number(),
  directInput: z.number(),
  directOutput: z.number(),
  offPeakOnly: z.boolean(),
});
export type WholesaleDiscount = z.infer<typeof WholesaleDiscountSchema>;

export const FreeModelRuleSchema = z.object({
  modelId: z.string(),
  modelName: z.string(),
  dailyRequestCap: z.number().nullable(),
  training: z.boolean(),
  zdr: z.boolean(),
  temporary: z.boolean(),
});
export type FreeModelRule = z.infer<typeof FreeModelRuleSchema>;

export const PlanTierV2Schema = z.object({
  name: z.string().min(1),
  monthlyPrice: z.number().nullable(),
  annualMonthlyPrice: z.number().nullable().optional(),
  poolArchitecture: PoolArchitectureSchema,
  monthlyCreditsUsd: z.number().nullable(),
  dualPools: z.object({ standardUsd: z.number(), premiumUsd: z.number() }).optional(),
  modelAllowances: z.record(z.string(), z.number()).default({}),
  rollingWindows: RollingWindowSchema,
  wholesaleOverlay: z.object({
    discounts: z.array(WholesaleDiscountSchema),
    markupPct: z.number(),
  }).optional(),
  freeModels: z.array(FreeModelRuleSchema).default([]),
  models: z.array(z.string()).default([]),
  peakSchedules: z.record(z.string(), PeakScheduleSchema).optional(),
  modelPricing: z.record(z.string(), z.object({ input: z.number(), output: z.number(), cacheRead: z.number().nullable(), cacheWrite: z.number().nullable() })).optional(),
  notes: z.string().optional(),
});
export type PlanTierV2 = z.infer<typeof PlanTierV2Schema>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');

export const ProviderV2Schema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(['coding-ide', 'coding-router', 'api-provider']),
  url: z.string().min(1),
  sourceUrls: z.array(z.string()).default([]),
  syncMode: SyncModeSchema,
  lastVerified: isoDate,
  stackingPolicy: StackingPolicySchema,
  stackingPolicyNote: z.string().optional(),
  dataTraining: z.string(),
  ipIndemnity: z.union([z.boolean(), z.string()]),
  gotchas: z.array(z.string()).default([]),
  tosHighlights: z.array(z.string()).default([]),
  tiers: z.array(PlanTierV2Schema),
});
export type ProviderV2 = z.infer<typeof ProviderV2Schema>;

export const NormalizedModelV2Schema = z.object({
  id: z.string(),
  name: z.string(),
  provider: z.string().nullable().optional(),
  contextLength: z.number().nullable().optional(),
  maxOutput: z.number().nullable().optional(),
  openWeights: z.boolean().nullable().optional(),
  pricing: z.object({
    // null = variable router pricing (OpenRouter -1 sentinel), not free.
    input: z.number().nullable(),
    output: z.number().nullable(),
    cacheRead: z.number().nullable(),
    cacheWrite: z.number().nullable(),
  }),
  codingIndex: z.number().nullable().optional(),
  intelligenceIndex: z.number().nullable().optional(),
}).passthrough();
export type NormalizedModelV2 = z.infer<typeof NormalizedModelV2Schema>;

export const BenchmarkEntryV2Schema = z.object({
  modelId: z.string().nullable().optional(),
  name: z.string(),
  codingIndex: z.number().nullable(),
  intelligenceIndex: z.number().nullable(),
  agenticIndex: z.number().nullable().optional(),
  valueScore: z.number().nullable().optional(),
}).passthrough();
export type BenchmarkEntryV2 = z.infer<typeof BenchmarkEntryV2Schema>;

export const CatalogSourceSchema = z.object({
  status: z.enum(['ok', 'stale', 'skipped']),
  updatedAt: z.string(),
  itemCount: z.number(),
});
export type CatalogSource = z.infer<typeof CatalogSourceSchema>;

export const CatalogV2Schema = z.object({
  schemaVersion: z.literal(2),
  generatedAt: z.string(),
  sources: z.record(z.string(), CatalogSourceSchema),
  providers: z.array(ProviderV2Schema),
  models: z.array(NormalizedModelV2Schema),
  benchmarks: z.array(BenchmarkEntryV2Schema),
});
export type CatalogV2 = z.infer<typeof CatalogV2Schema>;

// --- OpenCode Go raw API shapes (verified 2026-12-07) ---
export const GoCacheWriteSchema = z.union([z.number(), z.record(z.string(), z.number())]);
export type GoCacheWrite = z.infer<typeof GoCacheWriteSchema>;

export const GoCostTextSchema = z.object({
  input: z.object({
    price: z.number().optional(),
    cache: z.object({
      read: z.number().optional(),
      write: GoCacheWriteSchema.optional(),
    }).passthrough().optional(),
  }).passthrough().optional(),
  output: z.object({ price: z.number().optional() }).passthrough().optional(),
}).passthrough();

export const OpenCodeGoModelSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  canonical_id: z.string().optional(),
  type: z.string().optional(),
  open_weights: z.boolean().optional(),
  release_date: z.string().optional(),
  limit: z.object({ context: z.number().optional(), output: z.number().optional() }).passthrough().optional(),
  cost: z.record(z.string(), z.unknown()).optional(),
  go: z.object({
    monthly_usage: z.record(z.string(), z.number()).nullable().optional(),
    training: z.boolean().optional(),
    zdr: z.boolean().optional(),
    featured: z.boolean().optional(),
  }).passthrough().optional(),
}).passthrough();
export type OpenCodeGoModel = z.infer<typeof OpenCodeGoModelSchema>;

export const OpenCodeGoListSchema = z.object({
  object: z.string().optional(),
  data: z.array(OpenCodeGoModelSchema),
}).passthrough();
export type OpenCodeGoList = z.infer<typeof OpenCodeGoListSchema>;

/** Default rolling window: no caps, PAYG exempt (e.g. MOAT). */
export const NoRollingWindow: RollingWindow = {
  fiveHourFraction: null,
  fiveHourUsd: null,
  weeklyFraction: null,
  weeklyUsd: null,
  resetMode: 'none',
  paygOverflowExempt: true,
};
