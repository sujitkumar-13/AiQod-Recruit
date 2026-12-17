import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  buildSourceAttributedUrl,
  type BoardAdapterConfig,
  type BoardSessionStatus,
  type JobRequisition,
  type PostingRun,
} from '@yourats/shared';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge.component';

@Component({
  selector: 'app-job-details',
  standalone: true,
  imports: [CommonModule, FormsModule, StatusBadgeComponent, ConfirmDialogComponent],
  template: `
    @if (jobs.length === 0) {
      <div class="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-[#3B5BDB]">
          <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
            <rect width="20" height="14" x="2" y="6" rx="2" />
          </svg>
        </div>
        <h2 class="mt-4 text-base font-bold text-slate-900">No job requisitions yet</h2>
        <p class="mx-auto mt-1.5 max-w-md text-xs text-slate-500">
          Create your first job requisition to distribute across job boards and track candidates in your pipeline.
        </p>
        <button
          type="button"
          (click)="createJobClicked.emit()"
          class="mt-6 rounded-lg bg-[#3B5BDB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#3451C6]"
        >
          + Create Job Requisition
        </button>
      </div>
    } @else {
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <!-- Left Rail: Requisitions List -->
        <aside class="lg:col-span-4 space-y-3">
          <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-slate-800">Requisitions ({{ jobs.length }})</span>
              <button
                type="button"
                (click)="createJobClicked.emit()"
                class="rounded-lg bg-[#3B5BDB] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3451C6]"
              >
                + New Job
              </button>
            </div>
            <input
              type="text"
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
              placeholder="Search job title, code, department..."
              class="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#3B5BDB] focus:outline-none"
            />
            <div class="flex flex-wrap gap-1.5">
              @for (filter of statusFilters; track filter) {
                <button
                  type="button"
                  (click)="statusFilter.set(filter)"
                  [class]="
                    statusFilter() === filter
                      ? 'rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-[#3B5BDB]'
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
                    ? 'w-full rounded-xl border-2 border-[#3B5BDB] bg-white p-4 text-left shadow-xs'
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
                    <span class="font-mono text-xs font-semibold text-[#3B5BDB]">{{ job.code }}</span>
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
                    (click)="editJobClicked.emit(job)"
                    class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Edit Job
                  </button>
                  <button
                    type="button"
                    (click)="deleteTarget.set(job)"
                    class="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    (click)="openPostModal.emit()"
                    class="rounded-lg bg-[#3B5BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3451C6]"
                  >
                    Post to Job Boards
                  </button>
                </div>
              </div>

              <!-- Sub-tabs -->
              <div class="mt-5 flex gap-4 border-b border-slate-200 text-xs font-semibold">
                <button
                  type="button"
                  (click)="detailTab.set('overview')"
                  [class]="
                    detailTab() === 'overview'
                      ? 'border-b-2 border-[#3B5BDB] pb-2 text-[#3B5BDB]'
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
                      ? 'border-b-2 border-[#3B5BDB] pb-2 text-[#3B5BDB]'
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

                  @if (boardDetailEntries(job).length > 0) {
                    <div class="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                      <div class="font-bold text-slate-700">Board-Specific Mapping Fields</div>
                      <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        @for (entry of boardDetailEntries(job); track entry.key) {
                          <div>
                            <span class="font-semibold text-slate-600">{{ entry.label }}:</span>
                            <span class="ml-1 text-slate-800">{{ entry.value }}</span>
                          </div>
                        }
                      </div>
                    </div>
                  }

                  <div>
                    <div class="flex items-center justify-between">
                      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Board Distribution Status
                      </h3>
                      <button
                        type="button"
                        (click)="navigateTab.emit('history')"
                        class="text-xs font-semibold text-[#3B5BDB] hover:underline"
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
                  @if (job.responsibilities.length > 0) {
                    <div>
                      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Responsibilities</h3>
                      <ul class="mt-1.5 list-disc pl-5 text-sm text-slate-700 space-y-1">
                        @for (item of job.responsibilities; track item) {
                          <li>{{ item }}</li>
                        }
                      </ul>
                    </div>
                  }
                  @if (job.qualifications.length > 0) {
                    <div>
                      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Qualifications</h3>
                      <ul class="mt-1.5 list-disc pl-5 text-sm text-slate-700 space-y-1">
                        @for (item of job.qualifications; track item) {
                          <li>{{ item }}</li>
                        }
                      </ul>
                    </div>
                  }
                </div>
              }
            </div>
          }
        </section>
      </div>
    }

    <app-confirm-dialog
      [open]="deleteTarget() !== null"
      title="Delete Job Requisition?"
      [description]="'Are you sure you want to delete ' + (deleteTarget()?.title || '') + ' (' + (deleteTarget()?.code || '') + ')?'"
      confirmLabel="Delete Job"
      (cancelled)="deleteTarget.set(null)"
      (confirmed)="confirmDelete()"
    />
  `,
})
export class JobDetailsComponent {
  @Input({ required: true }) jobs: JobRequisition[] = [];
  @Input({ required: true }) selectedJobId = '';
  @Input() runs: PostingRun[] = [];
  @Input() adapters: BoardAdapterConfig[] = [];
  @Input() sessions: Record<string, BoardSessionStatus> = {};

  @Output() selectJob = new EventEmitter<string>();
  @Output() openPostModal = new EventEmitter<void>();
  @Output() createJobClicked = new EventEmitter<void>();
  @Output() editJobClicked = new EventEmitter<JobRequisition>();
  @Output() deleteJobClicked = new EventEmitter<string>();
  @Output() navigateTab = new EventEmitter<'history' | 'adapters'>();

  readonly statusFilters = ['All', 'Open', 'Draft', 'Paused', 'Closed'] as const;
  readonly searchQuery = signal('');
  readonly statusFilter = signal<'All' | 'Open' | 'Draft' | 'Paused' | 'Closed'>('All');
  readonly detailTab = signal<'overview' | 'requirements'>('overview');
  readonly deleteTarget = signal<JobRequisition | null>(null);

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

  boardDetailEntries(job: JobRequisition): Array<{ key: string; label: string; value: string }> {
    const details = job.boardDetails;
    if (!details) return [];
    const labels: Record<string, string> = {
      naukriIndustry: 'Naukri Industry',
      naukriFunctionalArea: 'Naukri Functional Area',
      internshalaStipend: 'Internshala Stipend',
      unstopEligibility: 'Unstop Eligibility',
    };
    return Object.entries(details)
      .filter(([, val]) => Boolean(val))
      .map(([key, value]) => ({ key, label: labels[key] || key, value }));
  }

  confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.deleteJobClicked.emit(target.id);
    this.deleteTarget.set(null);
  }
}
