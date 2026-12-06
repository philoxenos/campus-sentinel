import { KeyRound, ShieldCheck } from 'lucide-react';
import type { User } from '../types';

export interface PermissionMatrixPanelProps {
  currentUser: User;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function PermissionMatrixPanel(props: PermissionMatrixPanelProps) {
  const { currentUser } = props;

  return (
    <div className="duo-card p-6 sm:p-8 space-y-4">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--up-maroon-soft)] border-2 border-[var(--up-maroon-border)] flex items-center justify-center text-[var(--up-maroon)] shrink-0">
          <KeyRound className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-extrabold text-[var(--ink)]">
              User Permission Matrix
            </h2>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-[var(--up-green-soft)] text-[var(--up-green)] border border-[var(--up-green-border)]">
              <ShieldCheck className="w-4 h-4" />
              Rank {currentUser.hierarchy_rank} Scope
            </span>
          </div>
          <p className="text-base text-[var(--ink-muted)] leading-relaxed">
            Signed in as {currentUser.first_name} {currentUser.last_name}. The interactive 26-module RBAC matrix for accounts strictly below your hierarchy rank is wired here.
          </p>
        </div>
      </div>
    </div>
  );
}
