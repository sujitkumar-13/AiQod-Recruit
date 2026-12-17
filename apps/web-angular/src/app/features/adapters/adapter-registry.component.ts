import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { BoardAdapterConfig, BoardSessionStatus } from '@yourats/shared';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog.component';

export interface TelemetryAlertSummary {
  boardId: string;
  adapterVersion: string;
  runs: number;
  failureRate: number;
  needsAttention: boolean;
}

@Component({
  selector: 'app-adapter-registry',
  standalone: true,
  imports: [CommonModule, FormsModule, ConfirmDialogComponent],
  template: `
    <div class="space-y-6">
      <!-- Telemetry Alerts Banner -->
      @if (failingAlerts().length > 0) {
        <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <div class="font-bold">Adapter Health Alert — Elevated Fill Failure Rate</div>
          <div class="mt-1 space-y-1">
            @for (alert of failingAlerts(); track alert.boardId) {
              <div>
                <strong>{{ alert.boardId }}</strong> (v{{ alert.adapterVersion }}):
                {{ (alert.failureRate * 100).toFixed(0) }}% field failure across {{ alert.runs }} run(s).
                Update the adapter JSON selectors below without redeploying the extension.
              </div>
            }
          </div>
        </div>
      }

      <!-- Header -->
      <div class="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-base font-bold text-slate-900">Board Adapters &amp; Session Readiness</h2>
          <p class="text-xs text-slate-500">
            {{ connectedCount() }} of {{ enabledAdapters().length }} boards signed in · Remote JSON adapters stored in MongoDB
          </p>
        </div>

        <div class="flex flex-wrap gap-2 text-xs font-semibold">
          <button
            type="button"
            (click)="activeTab.set('connections')"
            [class]="
              activeTab() === 'connections'
                ? 'rounded-lg bg-indigo-50 px-3 py-1.5 text-[#3B5BDB]'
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
                ? 'rounded-lg bg-indigo-50 px-3 py-1.5 text-[#3B5BDB]'
                : 'rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100'
            "
          >
            Remote JSON Adapters
          </button>
        </div>
      </div>

      @if (activeTab() === 'connections') {
        @if (verificationNotice; as notice) {
          <div
            [class]="
              notice.kind === 'success'
                ? 'rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900'
                : 'rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900'
            "
          >
            {{ notice.message }}
          </div>
        }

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
                  class="font-semibold text-[#3B5BDB] hover:underline"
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
                    [disabled]="verifyingBoardId === adapter.boardId"
                    (click)="verifySession.emit(adapter.boardId)"
                    class="rounded-lg bg-[#3B5BDB] px-3 py-1.5 font-semibold text-white hover:bg-[#3451C6] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {{ verifyingBoardId === adapter.boardId ? 'Verifying...' : 'Verify Session' }}
                  </button>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <div class="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-2">
              @for (adapter of adapters; track adapter.boardId) {
                <button
                  type="button"
                  (click)="selectInspectedAdapter(adapter)"
                  [class]="
                    inspectedAdapter()?.boardId === adapter.boardId
                      ? 'rounded-lg bg-[#3B5BDB] px-3 py-1.5 text-xs font-semibold text-white'
                      : 'rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700'
                  "
                >
                  {{ adapter.shortName }} (v{{ adapter.version }})
                </button>
              }
            </div>
            @if (inspectedAdapter(); as adapter) {
              <button
                type="button"
                (click)="toggleJsonEditor(adapter)"
                class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {{ editingJson() ? 'View Table' : 'Edit Adapter JSON' }}
              </button>
            }
          </div>

          @if (inspectedAdapter(); as adapter) {
            @if (editingJson()) {
              <div class="space-y-3 text-xs">
                <textarea
                  [(ngModel)]="jsonDraft"
                  rows="16"
                  class="w-full rounded-lg border border-slate-300 p-3 font-mono text-[11px]"
                ></textarea>
                @if (jsonError()) {
                  <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                    {{ jsonError() }}
                  </div>
                }
                <div class="flex justify-end gap-2">
                  <button
                    type="button"
                    (click)="editingJson.set(false)"
                    class="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    (click)="submitAdapterJson(adapter.boardId)"
                    class="rounded-lg bg-[#3B5BDB] px-4 py-1.5 font-semibold text-white hover:bg-[#3451C6]"
                  >
                    Save Adapter JSON
                  </button>
                </div>
              </div>
            } @else {
              <div class="overflow-hidden rounded-lg border border-slate-200">
                <table class="min-w-full divide-y divide-slate-200 text-xs">
                  <thead class="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th class="px-3.5 py-2.5">Board Field</th>
                      <th class="px-3.5 py-2.5">ATS Source Field</th>
                      <th class="px-3.5 py-2.5">Type</th>
                      <th class="px-3.5 py-2.5">Selector / Label</th>
                      <th class="px-3.5 py-2.5">Required</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    @for (rule of adapter.fieldMappings; track rule.boardFieldId) {
                      <tr>
                        <td class="px-3.5 py-2 font-semibold text-slate-900">{{ rule.boardFieldLabel }}</td>
                        <td class="px-3.5 py-2 font-mono text-[11px] text-[#3B5BDB]">{{ rule.atsField }}</td>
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
          }
        </div>
      }

      @if (plannedAdapters().length > 0) {
        <div class="rounded-xl border border-slate-200 bg-white p-4">
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">
            Disabled / Partner-Restricted Adapters
          </h3>
          <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            @for (adapter of plannedAdapters(); track adapter.boardId) {
              <div class="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div class="font-bold text-slate-900">{{ adapter.displayName }}</div>
                <div class="mt-1 text-slate-500">{{ adapter.complianceNote }}</div>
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
  @Input() telemetryAlerts: TelemetryAlertSummary[] = [];
  @Input() verifyingBoardId: string | null = null;
  @Input() verificationNotice: { kind: 'success' | 'warning'; message: string } | null = null;

  @Output() connectOnBoard = new EventEmitter<string>();
  @Output() verifySession = new EventEmitter<string>();
  @Output() toggleSession = new EventEmitter<{ boardId: string; isAuthenticated: boolean }>();
  @Output() saveAdapterConfig = new EventEmitter<{
    boardId: string;
    patch: Partial<BoardAdapterConfig>;
  }>();

  readonly activeTab = signal<'connections' | 'mappings'>('connections');
  readonly inspectedBoardId = signal('naukri');
  readonly disconnectTarget = signal<BoardAdapterConfig | null>(null);
  readonly editingJson = signal(false);
  readonly jsonError = signal<string | null>(null);

  jsonDraft = '';

  enabledAdapters(): BoardAdapterConfig[] {
    return this.adapters.filter((a) => a.enabled);
  }

  plannedAdapters(): BoardAdapterConfig[] {
    return this.adapters.filter((a) => !a.enabled);
  }

  failingAlerts(): TelemetryAlertSummary[] {
    return this.telemetryAlerts.filter((a) => a.needsAttention);
  }

  inspectedAdapter(): BoardAdapterConfig | undefined {
    return this.adapters.find((a) => a.boardId === this.inspectedBoardId()) ?? this.adapters[0];
  }

  isBoardSignedIn(boardId: string): boolean {
    return Boolean(this.sessions[boardId]?.isAuthenticated);
  }

  connectedCount(): number {
    return this.enabledAdapters().filter((a) => this.sessions[a.boardId]?.isAuthenticated).length;
  }

  selectInspectedAdapter(adapter: BoardAdapterConfig): void {
    this.inspectedBoardId.set(adapter.boardId);
    this.editingJson.set(false);
    this.jsonError.set(null);
  }

  toggleJsonEditor(adapter: BoardAdapterConfig): void {
    if (!this.editingJson()) {
      this.jsonDraft = JSON.stringify(adapter, null, 2);
      this.jsonError.set(null);
      this.editingJson.set(true);
    } else {
      this.editingJson.set(false);
    }
  }

  submitAdapterJson(boardId: string): void {
    this.jsonError.set(null);
    try {
      const parsed = JSON.parse(this.jsonDraft) as Partial<BoardAdapterConfig>;
      this.saveAdapterConfig.emit({ boardId, patch: parsed });
      this.editingJson.set(false);
    } catch {
      this.jsonError.set('Invalid JSON syntax. Fix formatting before saving.');
    }
  }

  confirmDisconnect(): void {
    const target = this.disconnectTarget();
    if (!target) return;
    this.toggleSession.emit({ boardId: target.boardId, isAuthenticated: false });
    this.disconnectTarget.set(null);
  }
}
