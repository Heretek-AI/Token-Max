import type { CatalogV2 } from '../../lib/schemas.js';
import { HybridStacker } from './HybridStacker.js';
import { MoatCalculator } from './MoatCalculator.js';

export function OptimizerTab({ catalog }: Readonly<{ catalog: CatalogV2 }>) {
  return (
    <div className="px-4 py-4">
      <h2 className="text-xl font-bold">Hybrid Stacker</h2>
      <p className="tm-muted mt-1 text-sm">Subscriptions (shared proportional pools) + MOAT wholesale overlay + PAYG overflow, allocated against your monthly budget.</p>
      <div className="mt-4"><HybridStacker catalog={catalog} /></div>
      <MoatCalculator catalog={catalog} />
    </div>
  );
}
