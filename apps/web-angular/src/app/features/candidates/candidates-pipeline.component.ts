import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CANDIDATE_SOURCE_LABELS,
  CANDIDATE_STAGES,
  type CandidateRecord,
  type CandidateSourcePlatform,
  type CandidateStage,
  type EmailImportLog,
  type JobRequisition,
} from '@yourats/shared';
import { AtsApiService } from '../../core/services/ats-api.service';

@Component({
  selector: 'app-candidates-pipeline',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="space-y-6">
      <!-- Top Bar -->
      <div class="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-base font-bold text-slate-900">Candidates Pipeline</h2>
          <p class="text-xs text-slate-500">
            One-click extension capture, manual entry &amp; inbound email imports with deduplication
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="showEmailImporter.set(!showEmailImporter())"
            class="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {{ showEmailImporter() ? 'Hide Email Importer' : 'Import Application Email' }}
          </button>
          <button
            type="button"
            (click)="addCandidateClicked.emit()"
            [disabled]="jobs.length === 0"
            [title]="jobs.length === 0 ? 'Create a job requisition first' : 'Add candidate to a job'"
            class="rounded-lg bg-[#3B5BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3451C6] disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Add Candidate
          </button>
          <button
            type="button"
            (click)="refresh.emit()"
            [disabled]="loading"
            title="Refresh candidates list"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <svg
              [class]="loading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            <span>{{ loading ? 'Refreshing...' : 'Refresh' }}</span>
          </button>
        </div>
      </div>

      <!-- 4 KPI Summary Cards -->
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div class="rounded-xl border border-slate-200 bg-white p-4">
          <div class="text-xs font-medium text-slate-500">Total Candidates</div>
          <div class="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {{ candidates.length }}
          </div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4">
          <div class="text-xs font-medium text-slate-500">Interview &amp; Offer</div>
          <div class="mt-1.5 text-2xl font-bold text-[#3B5BDB] tabular-nums">
            {{ interviewOfferCount() }}
          </div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4">
          <div class="text-xs font-medium text-slate-500">Resumes Stored</div>
          <div class="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
            {{ resumesStoredCount() }}
          </div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white p-4">
          <div class="text-xs font-medium text-slate-500">Email Imports</div>
          <div class="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {{ emailImports.length }}
          </div>
        </div>
      </div>

      <!-- Email Import Drawer -->
      @if (showEmailImporter()) {
        <div class="rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">Inbound Application Email Parser</h3>
            <span class="text-[11px] text-slate-500">Paste a raw .eml / board alert email to parse &amp; import</span>
          </div>
          <textarea
            [(ngModel)]="rawEmail"
            rows="6"
            class="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs"
            placeholder="Paste raw board notification email (From, Subject, Candidate Name, Email, Phone, Skills)..."
          ></textarea>
          @if (emailFeedback()) {
            <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">
              {{ emailFeedback() }}
            </div>
          }
          <div class="flex justify-end gap-2">
            <button
              type="button"
              [disabled]="importingEmail() || !rawEmail.trim()"
              (click)="runEmailImport()"
              class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {{ importingEmail() ? 'Parsing...' : 'Parse & Import Candidate' }}
            </button>
          </div>
        </div>
      }

      <!-- Filters -->
      <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-4">
        <div class="relative">
          <svg
            class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            placeholder="Search name, email, skill..."
            class="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#3B5BDB] focus:outline-none"
          />
        </div>
        <select
          [ngModel]="jobFilter()"
          (ngModelChange)="jobFilter.set($event)"
          class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
        >
          <option value="all">All Job Requisitions</option>
          @for (job of jobs; track job.id) {
            <option [value]="job.id">{{ job.code }} · {{ job.title }}</option>
          }
        </select>
        <select
          [ngModel]="stageFilter()"
          (ngModelChange)="stageFilter.set($event)"
          class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
        >
          <option value="all">All Pipeline Stages</option>
          @for (st of stages; track st) {
            <option [value]="st">{{ st }}</option>
          }
        </select>
        <select
          [ngModel]="sourceFilter()"
          (ngModelChange)="sourceFilter.set($event)"
          class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
        >
          <option value="all">All Sources</option>
          @for (src of sourceOptions; track src.value) {
            <option [value]="src.value">{{ src.label }}</option>
          }
        </select>
      </div>

      <!-- Candidates Table / Rich Empty State -->
      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white">
        @if (filteredCandidates().length === 0) {
          @if (candidates.length === 0) {
            <div class="px-6 py-14 text-center">
              <div class="mx-auto flex h-12 w-12 items-center justify-center text-slate-300">
                <svg class="h-10 w-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <h3 class="mt-3 text-base font-bold text-slate-900">No candidates captured yet</h3>
              <p class="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                Capture profiles directly from job boards using the Chrome Extension's Save to ATS button,
                add candidates manually, or import application emails.
              </p>
              <div class="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  (click)="addCandidateClicked.emit()"
                  [disabled]="jobs.length === 0"
                  class="rounded-lg bg-[#3B5BDB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#3451C6] disabled:opacity-50"
                >
                  + Add Candidate
                </button>
                <button
                  type="button"
                  (click)="showEmailImporter.set(true)"
                  class="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Import Application Email
                </button>
              </div>
            </div>
          } @else {
            <div class="px-6 py-12 text-center">
              <div class="text-sm font-semibold text-slate-800">No candidates match your active filters</div>
              <button
                type="button"
                (click)="resetFilters()"
                class="mt-3 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear Filters
              </button>
            </div>
          }
        } @else {
          <div class="overflow-x-auto">
            <table class="min-w-full divide-y divide-slate-200 text-xs">
              <thead class="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th class="px-4 py-3">Candidate</th>
                  <th class="px-4 py-3">Source</th>
                  <th class="px-4 py-3">Skills</th>
                  <th class="px-4 py-3">Job &amp; Stage</th>
                  <th class="px-4 py-3">Resume</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (cand of filteredCandidates(); track cand.id) {
                  <tr class="hover:bg-slate-50/70">
                    <td class="px-4 py-3">
                      <div class="font-bold text-slate-900">{{ cand.fullName }}</div>
                      <div class="text-slate-500">
                        {{ cand.currentTitle || 'Title not captured' }}
                      </div>
                      <div class="mt-0.5 text-[11px] text-slate-500">
                        {{ cand.email || 'No email' }} · {{ cand.phone || 'No phone' }}
                      </div>
                    </td>
                    <td class="px-4 py-3">
                      <span class="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                        {{ sourceLabel(cand.sourcePlatform) }}
                      </span>
                    </td>
                    <td class="px-4 py-3">
                      <div class="flex flex-wrap gap-1 max-w-[220px]">
                        @for (skill of cand.skills.slice(0, 4); track skill) {
                          <span class="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700">
                            {{ skill }}
                          </span>
                        }
                      </div>
                    </td>
                    <td class="px-4 py-3 space-y-1.5">
                      @for (appLink of cand.applications; track appLink.jobId) {
                        <div class="flex items-center gap-2">
                          <span class="font-mono text-[11px] text-slate-600">{{ appLink.jobCode }}</span>
                          <select
                            [ngModel]="appLink.stage"
                            (ngModelChange)="changeStage(cand.id, appLink.jobId, $event)"
                            class="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold"
                          >
                            @for (st of stages; track st) {
                              <option [value]="st">{{ st }}</option>
                            }
                          </select>
                        </div>
                      }
                    </td>
                    <td class="px-4 py-3">
                      @if (cand.resume; as resume) {
                        <button
                          type="button"
                          (click)="downloadResume(cand.id, resume.fileName)"
                          class="font-semibold text-[#3B5BDB] hover:underline"
                        >
                          {{ resume.fileName }}
                        </button>
                      } @else {
                        <span class="text-slate-400">None</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <!-- Recent Email Import Logs -->
      @if (emailImports.length > 0) {
        <div class="rounded-xl border border-slate-200 bg-white p-4">
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recent Email Import Logs
          </h3>
          <div class="mt-2.5 space-y-2 text-xs">
            @for (log of emailImports.slice(0, 5); track log.id) {
              <div class="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <div>
                  <span class="font-semibold text-slate-800">{{ log.subject }}</span>
                  <span class="ml-2 text-slate-500">{{ log.message }}</span>
                </div>
                <span class="font-mono text-[11px] uppercase text-slate-600">{{ log.outcome }}</span>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class CandidatesPipelineComponent {
  private readonly atsApi = inject(AtsApiService);

  @Input() candidates: CandidateRecord[] = [];
  @Input() jobs: JobRequisition[] = [];
  @Input() emailImports: EmailImportLog[] = [];
  @Input() loading = false;

  @Output() refresh = new EventEmitter<void>();
  @Output() candidateUpdated = new EventEmitter<CandidateRecord>();
  @Output() emailImported = new EventEmitter<void>();
  @Output() addCandidateClicked = new EventEmitter<void>();

  readonly stages = CANDIDATE_STAGES;
  readonly sourceOptions: Array<{ value: CandidateSourcePlatform; label: string }> = (
    Object.entries(CANDIDATE_SOURCE_LABELS) as Array<[CandidateSourcePlatform, string]>
  ).map(([value, label]) => ({ value, label }));
  readonly searchQuery = signal('');
  readonly jobFilter = signal('all');
  readonly stageFilter = signal('all');
  readonly sourceFilter = signal('all');
  readonly showEmailImporter = signal(false);
  readonly importingEmail = signal(false);
  readonly emailFeedback = signal<string | null>(null);

  rawEmail = '';

  interviewOfferCount(): number {
    return this.candidates.filter((c) =>
      c.applications.some((a) => a.stage === 'Interview' || a.stage === 'Offer')
    ).length;
  }

  resumesStoredCount(): number {
    return this.candidates.filter((c) => Boolean(c.resume)).length;
  }

  resetFilters(): void {
    this.searchQuery.set('');
    this.jobFilter.set('all');
    this.stageFilter.set('all');
    this.sourceFilter.set('all');
  }

  sourceLabel(source: CandidateRecord['sourcePlatform']): string {
    return CANDIDATE_SOURCE_LABELS[source] || source;
  }

  filteredCandidates(): CandidateRecord[] {
    const q = this.searchQuery().trim().toLowerCase();
    const jobId = this.jobFilter();
    const stage = this.stageFilter();
    const source = this.sourceFilter();
    return this.candidates.filter((c) => {
      const matchesJob = jobId === 'all' || c.applications.some((a) => a.jobId === jobId);
      const matchesStage = stage === 'all' || c.applications.some((a) => a.stage === stage);
      const matchesSource = source === 'all' || c.sourcePlatform === source;
      const matchesQ =
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q) ||
        c.skills.some((s) => s.toLowerCase().includes(q));
      return matchesJob && matchesStage && matchesSource && matchesQ;
    });
  }

  async changeStage(candidateId: string, jobId: string, stage: CandidateStage): Promise<void> {
    const updated = await this.atsApi.updateCandidateStage({ candidateId, jobId, stage });
    this.candidateUpdated.emit(updated);
  }

  async downloadResume(candidateId: string, fileName: string): Promise<void> {
    await this.atsApi.downloadResume(candidateId, fileName);
  }

  async runEmailImport(): Promise<void> {
    if (!this.rawEmail.trim()) return;
    this.importingEmail.set(true);
    this.emailFeedback.set(null);
    try {
      const res = await this.atsApi.importCandidateEmail({ rawEmail: this.rawEmail });
      this.emailFeedback.set(res.log.message);
      this.rawEmail = '';
      this.emailImported.emit();
    } catch (err) {
      this.emailFeedback.set(err instanceof Error ? err.message : 'Email import failed.');
    } finally {
      this.importingEmail.set(false);
    }
  }
}
