import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import type { BoardAdapterConfig, BoardSessionStatus } from '@yourats/shared';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog.component';

@Component({
  selector: 'app-adapter-registry',
  standalone: true,
  imports: [CommonModule, ConfirmDialogComponent],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-base font-bold text-slate-900">Board Adapters &amp; Session Readiness</h2>
          <p class="text-xs text-slate-500">
            {{ connectedCount() }} of {{ enabledAdapters().length }} boards signed in · Passwords &amp; cookies are never stored by the ATS
          </p>
        </div>

        <div class="flex gap-2 text-xs font-semibold">
          <button
            type="button"
            (click)="activeTab.set('connections')"
            [class]="
              activeTab() === 'connections'
                ? 'rounded-lg bg-indigo-50 px-3 py-1.5 text-indigo-700'
                : 'rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100'
            "
          >
            Session Connections
          </button>
          <button
            type="button"
            (click)="activeTab.set('mappings')"
            [class]="
              activeTab() === 'mappings'
                ? 'rounded-lg bg-indigo-50 px-3 py-1.5 text-indigo-700'
                : 'rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100'
            "
          >
            JSON Field Mappings
          </button>
        </div>
      </div>

      @if (activeTab() === 'connections') {
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          @for (adapter of enabledAdapters(); track adapter.boardId) {
            <div class="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-sm font-bold text-slate-900">{{ adapter.displayName }}</span>
                    <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      v{{ adapter.version }}
                    </span>
                  </div>
                  <p class="mt-1 text-xs text-slate-500">{{ adapter.description }}</p>
                </div>

                @if (isBoardSignedIn(adapter.boardId)) {
                  <span class="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Connected
                  </span>
                } @else {
                  <span class="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    Not signed in
                  </span>
                }
              </div>

              <div class="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                {{ adapter.complianceNote }}
              </div>

              <div class="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  (click)="connectOnBoard.emit(adapter.boardId)"
                  class="font-semibold text-indigo-600 hover:underline"
                >
                  Open Board Portal →
                </button>

                @if (isBoardSignedIn(adapter.boardId)) {
                  <button
                    type="button"
                    (click)="disconnectTarget.set(adapter)"
                    class="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Mark Signed Out
                  </button>
                } @else {
                  <button
                    type="button"
                    (click)="toggleSession.emit({ boardId: adapter.boardId, isAuthenticated: true })"
                    class="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                  >
                    Mark Signed In
                  </button>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div class="flex flex-wrap gap-2">
            @for (adapter of enabledAdapters(); track adapter.boardId) {
              <button
                type="button"
                (click)="inspectedBoardId.set(adapter.boardId)"
                [class]="
                  inspectedAdapter()?.boardId === adapter.boardId
                    ? 'rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white'
                    : 'rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700'
                "
              >
                {{ adapter.shortName }} (v{{ adapter.version }})
              </button>
            }
          </div>

          @if (inspectedAdapter(); as adapter) {
            <div class="overflow-hidden rounded-lg border border-slate-200">
              <table class="min-w-full divide-y divide-slate-200 text-xs">
                <thead class="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th class="px-3.5 py-2.5">Board Field</th>
                    <th class="px-3.5 py-2.5">ATS Source Field</th>
                    <th class="px-3.5 py-2.5">Type</th>
                    <th class="px-3.5 py-2.5">Selector</th>
                    <th class="px-3.5 py-2.5">Required</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (rule of adapter.fieldMappings; track rule.boardFieldId) {
                    <tr>
                      <td class="px-3.5 py-2 font-semibold text-slate-900">{{ rule.boardFieldLabel }}</td>
                      <td class="px-3.5 py-2 font-mono text-[11px] text-indigo-700">{{ rule.atsField }}</td>
                      <td class="px-3.5 py-2 text-slate-600">{{ rule.type }}</td>
                      <td class="px-3.5 py-2 font-mono text-[11px] text-slate-500">{{ rule.selector }}</td>
                      <td class="px-3.5 py-2">
                        {{ rule.required ? 'Yes' : 'Optional' }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      }

      @if (plannedAdapters().length > 0) {
        <div class="rounded-xl border border-slate-200 bg-white p-4">
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">
            Planned Production Adapters (Swap Ready for Official APIs)
          </h3>
          <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            @for (adapter of plannedAdapters(); track adapter.boardId) {
              <div class="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div class="font-bold text-slate-900">{{ adapter.displayName }}</div>
                <div class="mt-1 text-slate-500">{{ adapter.statusLabel }}</div>
              </div>
            }
          </div>
        </div>
      }

      <app-confirm-dialog
        [open]="disconnectTarget() !== null"
        title="Mark Board Session Signed Out?"
        [description]="'Next posting run for ' + (disconnectTarget()?.displayName || '') + ' will prompt the recruiter to sign in manually on the board.'"
        confirmLabel="Mark Signed Out"
        (cancelled)="disconnectTarget.set(null)"
        (confirmed)="confirmDisconnect()"
      />
    </div>
  `,
})
export class AdapterRegistryComponent {
  @Input() adapters: BoardAdapterConfig[] = [];
  @Input() sessions: Record<string, BoardSessionStatus> = {};

  @Output() connectOnBoard = new EventEmitter<string>();
  @Output() toggleSession = new EventEmitter<{ boardId: string; isAuthenticated: boolean }>();

  readonly activeTab = signal<'connections' | 'mappings'>('connections');
  readonly inspectedBoardId = signal('naukri-sandbox');
  readonly disconnectTarget = signal<BoardAdapterConfig | null>(null);

  enabledAdapters(): BoardAdapterConfig[] {
    return this.adapters.filter((a) => a.enabled);
  }

  plannedAdapters(): BoardAdapterConfig[] {
    return this.adapters.filter((a) => !a.enabled);
  }

  inspectedAdapter(): BoardAdapterConfig | undefined {
    const list = this.enabledAdapters();
    return list.find((a) => a.boardId === this.inspectedBoardId()) ?? list[0];
  }

  isBoardSignedIn(boardId: string): boolean {
    return Boolean(this.sessions[boardId]?.isAuthenticated);
  }

  connectedCount(): number {
    return this.enabledAdapters().filter((a) => this.sessions[a.boardId]?.isAuthenticated).length;
  }

  confirmDisconnect(): void {
    const target = this.disconnectTarget();
    if (!target) return;
    this.toggleSession.emit({ boardId: target.boardId, isAuthenticated: false });
    this.disconnectTarget.set(null);
  }
}
