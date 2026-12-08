import { lazy, Suspense } from 'react';
import { useQueryState } from '../../hooks/useQueryState.js';
import { LoadingSpinner } from '../shared/LoadingSpinner.js';

const SessionReceipt = lazy(() => import('../../pages/SessionReceipt'));
const HardwareBreakeven = lazy(() => import('../../pages/HardwareBreakeven'));
const ReasoningExploder = lazy(() => import('../../pages/ReasoningExploder'));
const TeamEconomics = lazy(() => import('../../pages/TeamEconomics'));
const TosAudit = lazy(() => import('../../pages/TosAudit'));
const ConfigExporter = lazy(() => import('../../pages/ConfigExporter'));

const TOOLS = [
  { id: 'receipt', label: 'Session Receipt', el: <SessionReceipt /> },
  { id: 'hardware', label: 'Hardware Breakeven', el: <HardwareBreakeven /> },
  { id: 'reasoning', label: 'Reasoning Exploder', el: <ReasoningExploder /> },
  { id: 'teams', label: 'Team Economics', el: <TeamEconomics /> },
  { id: 'tos', label: 'ToS Audit', el: <TosAudit /> },
  { id: 'exporter', label: 'Config Exporter', el: <ConfigExporter /> },
] as const;

export function ToolsHub() {
  const [active, setActive] = useQueryState<string>('tool', 'receipt');
  const tool = TOOLS.find((t) => t.id === active) ?? TOOLS[0];
  return (
    <div className="px-4 py-4">
      <h2 className="text-xl font-bold">Tools</h2>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Tools">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={active === t.id} className="tm-pill" onClick={() => setActive(t.id)}>{t.label}</button>
        ))}
      </div>
      <div className="mt-4">
        <Suspense fallback={<LoadingSpinner />}>{tool.el}</Suspense>
      </div>
    </div>
  );
}
