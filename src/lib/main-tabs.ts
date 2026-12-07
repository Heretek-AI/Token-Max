export const MAIN_TABS = ['Results', 'Optimizer', 'Limits & Burst', 'Tools', 'Method & FAQ'] as const;
export type MainTab = (typeof MAIN_TABS)[number];
