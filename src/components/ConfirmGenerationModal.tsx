import React from 'react';
import { AlertTriangle, Coins, ShieldCheck, X } from 'lucide-react';

export interface PendingConfirmation {
  title: string;
  description: string;
  providerName: string;
  modelName: string;
  creditCost: number;
  requiresPaidKey: boolean;
  details?: string[];
  onConfirm: () => Promise<void>;
}

interface ConfirmGenerationModalProps {
  confirmation: PendingConfirmation | null;
  remainingCredits: number;
  isRunning: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmGenerationModal: React.FC<ConfirmGenerationModalProps> = ({
  confirmation,
  remainingCredits,
  isRunning,
  onCancel,
  onConfirm,
}) => {
  if (!confirmation) return null;

  const afterBalance = remainingCredits - confirmation.creditCost;
  const insufficient = afterBalance < 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-[#111218] border border-zinc-800 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/80">
          <h3 className="text-base font-semibold text-zinc-100">{confirmation.title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={isRunning}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-zinc-300 leading-relaxed">{confirmation.description}</p>

          <div className="bg-[#09090d] border border-zinc-800/80 rounded-lg p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Provider</span>
              <span className="text-zinc-200 font-medium">{confirmation.providerName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Model</span>
              <span className="font-mono text-zinc-300">{confirmation.modelName}</span>
            </div>
            {confirmation.details?.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between">
                <span className="text-zinc-400">Spec</span>
                <span className="text-zinc-300">{item}</span>
              </div>
            ))}
          </div>

          <div className="bg-[#09090d] border border-zinc-800/80 rounded-lg p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400 flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-indigo-400" />
                Generation Cost
              </span>
              <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                {confirmation.creditCost} credits
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Current Balance</span>
              <span className="font-mono text-zinc-200 tabular-nums">{remainingCredits} credits</span>
            </div>
            <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-medium">Remaining After Request</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  insufficient ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {afterBalance} credits
              </span>
            </div>
          </div>

          {confirmation.requiresPaidKey && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-indigo-950/30 border border-indigo-500/25 text-xs text-indigo-200">
              <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              <span>
                This request calls a paid-tier media model through the server proxy. Ensure a billing-enabled key is active in Settings &gt; Secrets.
              </span>
            </div>
          )}

          {insufficient && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>
                Insufficient credits. Request additional credits from an administrator or switch to a lower-cost operation.
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-3.5 bg-[#0d0e13] border-t border-zinc-800/80">
          <button
            type="button"
            onClick={onCancel}
            disabled={isRunning}
            className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800/70 hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isRunning || insufficient}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
          >
            {isRunning ? 'Starting Request...' : `Confirm & Generate (${confirmation.creditCost} cr)`}
          </button>
        </div>
      </div>
    </div>
  );
};
