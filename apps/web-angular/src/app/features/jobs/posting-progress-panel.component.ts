import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  POSTING_STATUS_META,
  type PostingQueueState,
  type PostingRun,
  type PostingStatus,
} from '@yourats/shared';
import type { ExtensionConnectionMode } from '../../core/services/extension-bridge.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge.component';

@Component({
  selector: 'app-posting-progress-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, StatusBadgeComponent],
  template: `
    <section class="rounded-xl border border-indigo-200 bg-white p-4 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <app-status-badge [status]="run.status" />
          <span class="text-sm font-bold text-slate-900">{{ run.boardName }}</span>
          <span class="text-xs text-slate-500">· {{ run.jobTitle }}</span>
          <span class="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {{ runMode === 'chrome_extension' ? 'Chrome Extension' : 'Sandbox Bridge' }}
          </span>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="toggleCompact.emit()"
            class="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            {{ compact ? 'Expand' : 'Compact' }}
          </button>
          <button
            type="button"
            (click)="dismiss.emit()"
            class="rounded-md px-2 py-1 text-xs text-slate-400 hover:text-slate-700"
          >
            ✕
          </button>
        </div>
      </div>

      @if (!compact) {
        <p class="mt-2 text-xs text-slate-600">{{ statusMeta().description }}</p>

        <!-- Step Pipeline -->
        <div class="mt-4 grid grid-cols-7 gap-1.5">
          @for (step of orderedStages; track step.id) {
            <div
              [class]="
                stepState(step.id) === 'done'
                  ? 'rounded-lg bg-emerald-50 px-2 py-1.5 text-center text-[11px] font-semibold text-emerald-700'
                  : stepState(step.id) === 'current'
                    ? 'rounded-lg bg-indigo-600 px-2 py-1.5 text-center text-[11px] font-semibold text-white'
                    : 'rounded-lg bg-slate-100 px-2 py-1.5 text-center text-[11px] font-medium text-slate-500'
              "
            >
              {{ step.shortLabel }}
            </div>
          }
        </div>

        @if (run.unfilledFields.length > 0) {
          <div class="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <div class="font-semibold">
              {{ run.unfilledFields.length }} field(s) need manual review:
            </div>
            <ul class="mt-1 list-disc pl-4 space-y-0.5">
              @for (item of run.unfilledFields; track item.boardFieldId) {
                <li>
                  <strong>{{ item.label }}</strong> ({{ item.required ? 'Required' : 'Optional' }}):
                  {{ item.reason }}
                </li>
              }
            </ul>
          </div>
        }

        @if (run.errorMessage) {
          <div class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {{ run.errorMessage }}
          </div>
        }

        @if (run.publishedUrl) {
          <div class="mt-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
            <span class="font-semibold text-emerald-800">
              Live URL: <span class="font-mono">{{ run.publishedUrl }}</span>
            </span>
          </div>
        }

        <!-- Actions -->
        <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div class="flex flex-wrap gap-2">
            @if (run.status === 'waiting_for_login') {
              <button
                type="button"
                (click)="resumeAfterLogin.emit()"
                class="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
              >
                I Signed In — Resume Fill
              </button>
            }
            <button
              type="button"
              (click)="retryFill.emit()"
              class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Re-fill Fields
            </button>
            <button
              type="button"
              (click)="openBoardView.emit()"
              class="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              Open Board Form
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            @if (run.status === 'ready_for_review' || run.status === 'requires_manual_action') {
              <input
                type="text"
                [(ngModel)]="manualUrlDraft"
                placeholder="Paste live job URL (optional)"
                class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                (click)="confirmManualPublish.emit(manualUrlDraft.trim() || undefined)"
                class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Confirm Published
              </button>
            }

            @if (hasMoreQueued()) {
              <button
                type="button"
                (click)="skipCurrentBoard.emit()"
                class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Skip
              </button>
              <button
                type="button"
                (click)="advanceQueue.emit()"
                class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Next Board →
              </button>
            }
          </div>
        </div>
      }
    </section>
  `,
})
export class PostingProgressPanelComponent {
  @Input({ required: true }) run!: PostingRun;
  @Input() queue: PostingQueueState | null = null;
  @Input() runMode: ExtensionConnectionMode = 'sandbox_bridge';
  @Input() compact = false;

  @Output() toggleCompact = new EventEmitter<void>();
  @Output() resumeAfterLogin = new EventEmitter<void>();
  @Output() retryFill = new EventEmitter<void>();
  @Output() confirmManualPublish = new EventEmitter<string | undefined>();
  @Output() openBoardView = new EventEmitter<void>();
  @Output() advanceQueue = new EventEmitter<void>();
  @Output() skipCurrentBoard = new EventEmitter<void>();
  @Output() dismiss = new EventEmitter<void>();

  manualUrlDraft = '';

  readonly orderedStages: Array<{ id: PostingStatus; shortLabel: string }> = [
    { id: 'not_started', shortLabel: 'Start' },
    { id: 'connecting', shortLabel: 'Connect' },
    { id: 'opening_board', shortLabel: 'Open' },
    { id: 'waiting_for_login', shortLabel: 'Login' },
    { id: 'filling_details', shortLabel: 'Auto-Fill' },
    { id: 'ready_for_review', shortLabel: 'Review' },
    { id: 'published', shortLabel: 'Published' },
  ];

  statusMeta() {
    return POSTING_STATUS_META[this.run.status] ?? POSTING_STATUS_META.not_started;
  }

  hasMoreQueued(): boolean {
    return Boolean(this.queue && this.queue.activeIndex < this.queue.items.length - 1);
  }

  stepState(stage: PostingStatus): 'done' | 'current' | 'pending' {
    const normalized =
      this.run.status === 'requires_manual_action' ? 'ready_for_review' : this.run.status;
    const currentIdx = this.orderedStages.findIndex((s) => s.id === normalized);
    const stageIdx = this.orderedStages.findIndex((s) => s.id === stage);
    if (this.run.status === 'failed') {
      return stageIdx <= 1 ? 'done' : 'pending';
    }
    if (stageIdx < currentIdx) return 'done';
    if (stageIdx === currentIdx) return 'current';
    return 'pending';
  }
}
