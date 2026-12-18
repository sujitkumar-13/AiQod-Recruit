import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type {
  BoardAdapterConfig,
  BoardPayloadResponse,
  BoardSessionStatus,
  JobRequisition,
  PostingRun,
} from '@yourats/shared';
import { AtsApiService } from '../../core/services/ats-api.service';
import type { ExtensionConnectionMode } from '../../core/services/extension-bridge.service';

@Component({
  selector: 'app-post-to-boards-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (isOpen) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
        <div
          class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <!-- Header -->
          <div class="flex items-start justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 class="text-base font-bold text-slate-900">Post to Job Boards</h2>
              <p class="mt-0.5 text-xs text-slate-500">
                {{ job.title }} ({{ job.code }}) · Human-in-the-loop assisted posting
              </p>
            </div>
            <button
              type="button"
              (click)="closeModal.emit()"
              class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <!-- Body -->
          <div class="flex-1 space-y-4 overflow-y-auto px-6 py-4">
            <!-- Extension Status Banner -->
            <div
              [class]="
                extensionDetected
                  ? 'flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs'
                  : 'flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs'
              "
            >
              <div>
                <div class="font-bold text-slate-900">
                  {{
                    extensionDetected
                      ? 'YourATS Chrome Extension Detected & Connected'
                      : 'Chrome Extension Not Detected (Sandbox Bridge Available)'
                  }}
                </div>
                <div class="mt-0.5 text-slate-600">
                  {{
                    extensionDetected
                      ? 'Extension will open each board tab, fill fields, and pause for your final Post click.'
                      : 'Load the WXT extension in Chrome or test directly with Sandbox Bridge mode.'
                  }}
                </div>
              </div>
              <button
                type="button"
                (click)="recheckExtension.emit()"
                class="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Re-check
              </button>
            </div>

            <!-- Connection Mode -->
            <div class="flex flex-wrap items-center gap-3 text-xs">
              <span class="font-semibold text-slate-600">Execution Mode:</span>
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="connMode"
                  [checked]="connectionMode === 'chrome_extension'"
                  (change)="changeMode.emit('chrome_extension')"
                />
                <span>Chrome Extension (MV3)</span>
              </label>
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="connMode"
                  [checked]="connectionMode === 'sandbox_bridge'"
                  (change)="changeMode.emit('sandbox_bridge')"
                />
                <span>Built-in Sandbox Bridge</span>
              </label>
            </div>

            <!-- Boards Selection -->
            <div class="space-y-2.5">
              <div class="text-xs font-bold uppercase tracking-wider text-slate-500">
                Select Boards
              </div>

              @for (adapter of enabledAdapters(); track adapter.boardId) {
                <div
                  (click)="toggleBoard(adapter.boardId)"
                  [class]="
                    isBoardSelected(adapter.boardId)
                      ? 'block cursor-pointer rounded-xl border-2 border-[#2563EB] bg-blue-50/30 p-3.5 transition-colors'
                      : 'block cursor-pointer rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-300 transition-colors'
                  "
                >
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-sm font-bold text-slate-900">{{ adapter.displayName }}</span>
                        <span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                          v{{ adapter.version }}
                        </span>
                        @if (isBoardSignedIn(adapter.boardId)) {
                          <span class="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Signed in
                          </span>
                        } @else {
                          <span class="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                            Login prompt
                          </span>
                        }
                      </div>
                      <p class="mt-1 text-xs text-slate-500">{{ adapter.description }}</p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      [attr.aria-checked]="isBoardSelected(adapter.boardId)"
                      [attr.aria-label]="'Toggle ' + adapter.displayName"
                      (click)="$event.stopPropagation(); toggleBoard(adapter.boardId)"
                      [class]="
                        isBoardSelected(adapter.boardId)
                          ? 'relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-[#2563EB] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30'
                          : 'relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-slate-200 transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-slate-300'
                      "
                    >
                      <span
                        [class]="
                          isBoardSelected(adapter.boardId)
                            ? 'inline-block h-5 w-5 translate-x-5 rounded-full bg-white shadow-xs transition-transform duration-150'
                            : 'inline-block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow-xs transition-transform duration-150'
                        "
                      ></span>
                    </button>
                  </div>

                  @if (payloads()[adapter.boardId]; as preview) {
                    @if (!preview.isValidForLaunch) {
                      <div class="mt-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        <div class="font-semibold">
                          Missing required fields ({{ preview.missingRequiredFields.length }}):
                        </div>
                        <ul class="mt-1 list-disc pl-4">
                          @for (issue of preview.missingRequiredFields; track issue.boardFieldId) {
                            <li>{{ issue.boardFieldLabel }} — {{ issue.reason }}</li>
                          }
                        </ul>
                        <button
                          type="button"
                          (click)="$event.stopPropagation(); fixMissingFields.emit(); closeModal.emit()"
                          class="mt-1.5 font-semibold underline"
                        >
                          Fix Job Fields →
                        </button>
                      </div>
                    } @else if (preview.optionalGaps.length > 0) {
                      <div class="mt-2 text-[11px] text-amber-700">
                        Optional fields blank: {{ optionalGapLabels(preview) }}
                      </div>
                    } @else {
                      <div class="mt-2 text-[11px] font-medium text-emerald-700">
                        All required fields ready · Apply link: {{ preview.applicationUrl }}
                      </div>
                    }
                  }
                </div>
              }
            </div>

            @if (activeConflictRun()) {
              <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <div class="font-semibold">Active run already in progress ({{ activeConflictRun()?.runId }})</div>
                <label class="mt-2 flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" [(ngModel)]="allowDuplicateOverride" />
                  <span>Start a new run anyway (allow duplicate)</span>
                </label>
              </div>
            }

            @if (launchError()) {
              <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {{ launchError() }}
              </div>
            }
          </div>

          <!-- Footer -->
          <div class="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
            <button
              type="button"
              (click)="openBoardAdapters.emit(); closeModal.emit()"
              class="text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              Manage Board Sessions
            </button>
            <div class="flex gap-2.5">
              <button
                type="button"
                (click)="closeModal.emit()"
                class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                [disabled]="launching() || selectedBoardIds().length === 0 || hasBlockingGap()"
                (click)="launch()"
                class="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {{
                  launching()
                    ? 'Launching...'
                    : 'Open ' + selectedBoardIds().length + ' Board(s)'
                }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class PostToBoardsModalComponent implements OnChanges {
  private readonly atsApi = inject(AtsApiService);

  @Input() isOpen = false;
  @Input({ required: true }) job!: JobRequisition;
  @Input() adapters: BoardAdapterConfig[] = [];
  @Input() sessions: Record<string, BoardSessionStatus> = {};
  @Input() activeRuns: PostingRun[] = [];
  @Input() preselectedBoardId: string | null = null;
  @Input() extensionDetected = false;
  @Input() connectionMode: ExtensionConnectionMode = 'sandbox_bridge';

  @Output() changeMode = new EventEmitter<ExtensionConnectionMode>();
  @Output() recheckExtension = new EventEmitter<void>();
  @Output() openBoardAdapters = new EventEmitter<void>();
  @Output() fixMissingFields = new EventEmitter<void>();
  @Output() closeModal = new EventEmitter<void>();
  @Output() startPostingQueue = new EventEmitter<{
    boardIds: string[];
    mode: ExtensionConnectionMode;
    allowDuplicate: boolean;
  }>();

  readonly selectedBoardIds = signal<string[]>(['linkedin']);
  readonly payloads = signal<Record<string, BoardPayloadResponse>>({});
  readonly launchError = signal<string | null>(null);
  readonly launching = signal(false);
  allowDuplicateOverride = false;

  ngOnChanges(): void {
    if (!this.isOpen || !this.job) return;
    this.launchError.set(null);
    const enabled = this.enabledAdapters();
    if (this.preselectedBoardId && enabled.some((a) => a.boardId === this.preselectedBoardId)) {
      this.selectedBoardIds.set([this.preselectedBoardId]);
    } else {
      const validSelection = this.selectedBoardIds().filter((id) =>
        enabled.some((a) => a.boardId === id)
      );
      if (validSelection.length > 0) {
        this.selectedBoardIds.set(validSelection);
      } else if (enabled.length > 0) {
        this.selectedBoardIds.set([enabled[0].boardId]);
      } else {
        this.selectedBoardIds.set([]);
      }
    }
    void this.loadPreviews();
  }

  enabledAdapters(): BoardAdapterConfig[] {
    return this.adapters.filter((a) => a.enabled);
  }

  isBoardSignedIn(boardId: string): boolean {
    return Boolean(this.sessions[boardId]?.isAuthenticated);
  }

  isBoardSelected(boardId: string): boolean {
    return this.selectedBoardIds().includes(boardId);
  }

  toggleBoard(boardId: string): void {
    const current = this.selectedBoardIds();
    if (current.includes(boardId)) {
      this.selectedBoardIds.set(current.filter((id) => id !== boardId));
    } else {
      this.selectedBoardIds.set([...current, boardId]);
    }
    void this.loadPreviews();
  }

  async loadPreviews(): Promise<void> {
    const ids = this.selectedBoardIds();
    const next: Record<string, BoardPayloadResponse> = {};
    await Promise.all(
      ids.map(async (boardId) => {
        try {
          next[boardId] = await this.atsApi.fetchBoardPayloadPreview(this.job.id, boardId);
        } catch {
          // Ignore single board preview errors in modal list
        }
      })
    );
    this.payloads.set(next);
  }

  optionalGapLabels(preview: BoardPayloadResponse): string {
    return preview.optionalGaps.map((g) => g.boardFieldLabel).join(', ');
  }

  hasBlockingGap(): boolean {
    const map = this.payloads();
    return this.selectedBoardIds().some((id) => map[id] && !map[id].isValidForLaunch);
  }

  activeConflictRun(): PostingRun | undefined {
    const selected = this.selectedBoardIds();
    return this.activeRuns.find(
      (r) =>
        r.jobId === this.job.id &&
        selected.includes(r.boardId) &&
        r.status !== 'published' &&
        r.status !== 'failed'
    );
  }

  launch(): void {
    this.launching.set(true);
    this.launchError.set(null);
    this.startPostingQueue.emit({
      boardIds: this.selectedBoardIds(),
      mode: this.connectionMode,
      allowDuplicate: this.allowDuplicateOverride,
    });
    this.launching.set(false);
  }
}
