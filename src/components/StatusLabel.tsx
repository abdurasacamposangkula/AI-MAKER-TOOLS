// src/components/StatusLabel.tsx
import {
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  XCircle,
} from 'lucide-react';
import type { ProviderStatus } from '../types/studio';

interface StatusLabelProps {
  status: ProviderStatus;
  latencyMs?: number | null;
}

export function StatusLabel({ status, latencyMs }: StatusLabelProps) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Connected</span>
        {typeof latencyMs === 'number' && (
          <span className="font-mono tabular-nums text-slate-400">
            · {latencyMs}ms
          </span>
        )}
      </span>
    );
  }

  if (status === 'unconfigured') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Env Missing</span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Failed</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 whitespace-nowrap">
      <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Untested</span>
    </span>
  );
}
