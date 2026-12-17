import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  buildSourceAttributedUrl,
  type BoardAdapterConfig,
  type BoardSessionStatus,
  type JobRequisition,
  type PostingRun,
} from '@yourats/shared';
import { StatusBadgeComponent } from '../../shared/components/status-badge.component';

@Component({
  selector: 'app-job-details',
  standalone: true,
  imports: [CommonModule, FormsModule, StatusBadgeComponent],
  template: `
    <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <!-- Left Rail: Requisitions List -->
      <aside class="lg:col-span-4 space-y-3">
        <div class="rounded-xl border border-slate-200 bg-white p-3.5">
          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            placeholder="Search job title, code, department..."
            class="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          <div class="mt-2.5 flex flex-wrap gap-1.5">
            @for (filter of statusFilters; track filter) {
              <button
                type="button"
                (click)="statusFilter.set(filter)"
                [class]="
                  statusFilter() === filter
                    ? 'rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700'
                    : 'rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100'
                "
              >
                {{ filter }}
              </button>
            }
          </div>
        </div>

        <div class="space-y-2">
          @for (job of filteredJobs(); track job.id) {
            <button
              type="button"
              (click)="selectJob.emit(job.id)"
              [class]="
                job.id === selectedJob()?.id
                  ? 'w-full rounded-xl border-2 border-indigo-600 bg-white p-4 text-left shadow-xs'
                  : 'w-full rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-slate-300'
              "
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono text-[11px] font-semibold text-slate-500">{{ job.code }}</span>
                <span
                  [class]="
                    job.status === 'Open'
                      ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700'
                      : 'rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700'
                  "
                >
                  {{ job.status }}
                </span>
              </div>
              <div class="mt-1.5 text-sm font-bold text-slate-900">{{ job.title }}</div>
              <div class="mt-1 text-xs text-slate-500">
                {{ job.location || 'Location missing' }} · {{ job.workMode }} · {{ job.employmentType }}
              </div>
            </button>
          }
        </div>
      </aside>

      <!-- Main Detail Area -->
      <section class="lg:col-span-8 space-y-5">
        @if (selectedJob(); as job) {
          <div class="rounded-xl border border-slate-200 bg-white p-5">
            <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-mono text-xs font-semibold text-indigo-700">{{ job.code }}</span>
                  <span class="text-xs text-slate-400">·</span>
                  <span class="text-xs font-medium text-slate-600">{{ job.department }}</span>
                </div>
                <h2 class="mt-1 text-xl font-bold text-slate-900">{{ job.title }}</h2>
                <p class="mt-1 text-xs text-slate-600">
                  {{ job.companyName }} · {{ job.location || 'Missing location' }} ·
                  {{ job.workMode }} · {{ job.experienceRange.minYears }}–{{ job.experienceRange.maxYears }} yrs
                </p>
              </div>

              <div class="flex flex-wrap gap-2">
                <button
                  type="button"
                  (click)="startEdit(job)"
                  class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Edit Job Fields
                </button>
                <button
                  type="button"
                  (click)="openPostModal.emit()"
                  class="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Post to Job Boards
                </button>
              </div>
            </div>

            @if (editing()) {
              <div class="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                <div class="text-xs font-bold text-slate-800">Quick Edit Requisition Fields</div>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-600">Location</label>
                    <input
                      type="text"
                      [(ngModel)]="locationDraft"
                      class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      placeholder="e.g. Bengaluru, Karnataka"
                    />
                  </div>
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-600">Salary Min (INR)</label>
                    <input
                      type="number"
                      [(ngModel)]="salaryMinDraft"
                      class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-600">Salary Max (INR)</label>
                    <input
                      type="number"
                      [(ngModel)]="salaryMaxDraft"
                      class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                @if (editError()) {
                  <div class="text-xs font-medium text-red-600">{{ editError() }}</div>
                }
                <div class="flex justify-end gap-2">
                  <button
                    type="button"
                    (click)="editing.set(false)"
                    class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    [disabled]="saving()"
                    (click)="saveEdit(job.id)"
                    class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {{ saving() ? 'Saving...' : 'Save Changes' }}
                  </button>
                </div>
              </div>
            }

            <!-- Sub-tabs -->
            <div class="mt-5 flex gap-4 border-b border-slate-200 text-xs font-semibold">
              <button
                type="button"
                (click)="detailTab.set('overview')"
                [class]="
                  detailTab() === 'overview'
                    ? 'border-b-2 border-indigo-600 pb-2 text-indigo-600'
                    : 'pb-2 text-slate-500 hover:text-slate-800'
                "
              >
                Overview &amp; Distribution
              </button>
              <button
                type="button"
                (click)="detailTab.set('requirements')"
                [class]="
                  detailTab() === 'requirements'
                    ? 'border-b-2 border-indigo-600 pb-2 text-indigo-600'
                    : 'pb-2 text-slate-500 hover:text-slate-800'
                "
              >
                Requirements &amp; Skills
              </button>
            </div>

            @if (detailTab() === 'overview') {
              <div class="mt-4 space-y-5">
                <div>
                  <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Description</h3>
                  <p class="mt-1.5 whitespace-pre-line text-sm text-slate-700">{{ job.description }}</p>
                </div>

                <div>
                  <div class="flex items-center justify-between">
                    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Board Distribution Status
                    </h3>
                    <button
                      type="button"
                      (click)="navigateTab.emit('history')"
                      class="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      View all runs →
                    </button>
                  </div>

                  <div class="mt-2.5 overflow-hidden rounded-lg border border-slate-200">
                    <table class="min-w-full divide-y divide-slate-200 text-xs">
                      <thead class="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
                        <tr>
                          <th class="px-3.5 py-2.5">Board</th>
                          <th class="px-3.5 py-2.5">Session</th>
                          <th class="px-3.5 py-2.5">Latest Run</th>
                          <th class="px-3.5 py-2.5">Apply Link Attribution</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-100 bg-white">
                        @for (adapter of enabledAdapters(); track adapter.boardId) {
                          <tr>
                            <td class="px-3.5 py-2.5 font-semibold text-slate-900">
                              {{ adapter.shortName }}
                            </td>
                            <td class="px-3.5 py-2.5">
                              @if (isBoardSignedIn(adapter.boardId)) {
                                <span class="text-emerald-700 font-medium">Signed in</span>
                              } @else {
                                <span class="text-slate-500">Sign-in needed</span>
                              }
                            </td>
                            <td class="px-3.5 py-2.5">
                              @if (latestRunFor(job.id, adapter.boardId); as latest) {
                                <app-status-badge [status]="latest.status" />
                              } @else {
                                <span class="text-slate-400">Not posted</span>
                              }
                            </td>
                            <td class="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 truncate max-w-[220px]">
                              {{ getAttributedUrl(job, adapter.boardId) }}
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            } @else {
              <div class="mt-4 space-y-4">
                <div>
                  <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Key Skills</h3>
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    @for (skill of job.skills; track skill) {
                      <span class="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                        {{ skill }}
                      </span>
                    }
                  </div>
                </div>
                <div>
                  <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Responsibilities</h3>
                  <ul class="mt-1.5 list-disc pl-5 text-sm text-slate-700 space-y-1">
                    @for (item of job.responsibilities; track item) {
                      <li>{{ item }}</li>
                    }
                  </ul>
                </div>
                <div>
                  <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Qualifications</h3>
                  <ul class="mt-1.5 list-disc pl-5 text-sm text-slate-700 space-y-1">
                    @for (item of job.qualifications; track item) {
                      <li>{{ item }}</li>
                    }
                  </ul>
                </div>
              </div>
            }
          </div>
        }
      </section>
    </div>
  `,
})
export class JobDetailsComponent implements OnChanges {
  @Input({ required: true }) jobs: JobRequisition[] = [];
  @Input({ required: true }) selectedJobId = '';
  @Input() externalEditTrigger = 0;
  @Input() runs: PostingRun[] = [];
  @Input() adapters: BoardAdapterConfig[] = [];
  @Input() sessions: Record<string, BoardSessionStatus> = {};

  @Output() selectJob = new EventEmitter<string>();
  @Output() openPostModal = new EventEmitter<void>();
  @Output() updateJob = new EventEmitter<{ jobId: string; patch: Partial<JobRequisition> }>();
  @Output() navigateTab = new EventEmitter<'history' | 'adapters' | 'mock_board'>();

  readonly statusFilters = ['All', 'Open', 'Draft', 'Paused'] as const;
  readonly searchQuery = signal('');
  readonly statusFilter = signal<'All' | 'Open' | 'Draft' | 'Paused'>('All');
  readonly detailTab = signal<'overview' | 'requirements'>('overview');
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly editError = signal<string | null>(null);

  locationDraft = '';
  salaryMinDraft = '';
  salaryMaxDraft = '';

  ngOnChanges(): void {
    if (this.externalEditTrigger > 0) {
      const current = this.selectedJob();
      if (current) this.startEdit(current);
    }
  }

  selectedJob(): JobRequisition | undefined {
    return this.jobs.find((j) => j.id === this.selectedJobId) ?? this.jobs[0];
  }

  filteredJobs(): JobRequisition[] {
    const q = this.searchQuery().trim().toLowerCase();
    const filter = this.statusFilter();
    return this.jobs.filter((job) => {
      const matchesStatus = filter === 'All' || job.status === filter;
      const matchesQ =
        !q ||
        job.title.toLowerCase().includes(q) ||
        job.code.toLowerCase().includes(q) ||
        job.department.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q);
      return matchesStatus && matchesQ;
    });
  }

  enabledAdapters(): BoardAdapterConfig[] {
    return this.adapters.filter((a) => a.enabled);
  }

  isBoardSignedIn(boardId: string): boolean {
    return Boolean(this.sessions[boardId]?.isAuthenticated);
  }

  latestRunFor(jobId: string, boardId: string): PostingRun | undefined {
    return this.runs.find((r) => r.jobId === jobId && r.boardId === boardId);
  }

  getAttributedUrl(job: JobRequisition, boardId: string): string {
    return buildSourceAttributedUrl(job.applicationBaseUrl, boardId);
  }

  startEdit(job: JobRequisition): void {
    this.locationDraft = job.location;
    this.salaryMinDraft = job.salaryRange ? String(job.salaryRange.min) : '2400000';
    this.salaryMaxDraft = job.salaryRange ? String(job.salaryRange.max) : '3600000';
    this.editError.set(null);
    this.editing.set(true);
  }

  saveEdit(jobId: string): void {
    const min = Number(this.salaryMinDraft);
    const max = Number(this.salaryMaxDraft);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) {
      this.editError.set('Enter valid salary numbers with Max >= Min.');
      return;
    }
    this.saving.set(true);
    this.editError.set(null);
    this.updateJob.emit({
      jobId,
      patch: {
        location: this.locationDraft.trim(),
        salaryRange: { min, max, currency: 'INR', period: 'Annual' },
      },
    });
    this.saving.set(false);
    this.editing.set(false);
  }
}
