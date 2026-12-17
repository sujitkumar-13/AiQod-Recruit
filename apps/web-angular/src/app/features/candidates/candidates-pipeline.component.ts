import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CANDIDATE_SOURCE_LABELS,
  CANDIDATE_STAGES,
  type CandidateRecord,
  type CandidateStage,
  type EmailImportLog,
  type JobRequisition,
} from '@yourats/shared';
import { AtsApiService } from '../../core/services/ats-api.service';

const SAMPLE_RAW_EML = `From: Naukri Application Alerts <notifications@naukri.com>
Subject: New Application for REQ-2026-014 - Senior Full-Stack Engineer (Platform)

Candidate Name: Kavya Srinivasan
Candidate Email: kavya.srinivasan@example.com
Phone: +91-98450-11223
Current Role: Senior Software Engineer at FinStack
Experience: 6.5 Years
Skills: TypeScript, Angular, Node.js, PostgreSQL, REST APIs
Profile URL: https://www.naukri.com/profile/kavya-srinivasan

Notes: Looking for Senior Full-Stack Engineer (Platform) opportunities in Bengaluru.`;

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
            One-click extension capture &amp; inbound board email imports with deduplication
          </p>
        </div>

        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            (click)="showEmailImporter.set(!showEmailImporter())"
            class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {{ showEmailImporter() ? 'Hide Email Importer' : 'Import Application Email' }}
          </button>
          <button
            type="button"
            (click)="openSandboxCapture.emit()"
            class="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Test Capture on Board
          </button>
        </div>
      </div>

      <!-- Email Import Drawer -->
      @if (showEmailImporter()) {
        <div class="rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">Inbound Application Email Parser</h3>
            <button
              type="button"
              (click)="rawEmail = sampleEmail"
              class="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Load Sample Naukri Alert
            </button>
          </div>
          <textarea
            [(ngModel)]="rawEmail"
            rows="6"
            class="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs"
            placeholder="Paste raw board notification email..."
          ></textarea>
          @if (emailFeedback()) {
            <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">
              {{ emailFeedback() }}
            </div>
          }
          <div class="flex justify-end gap-2">
            <button
              type="button"
              [disabled]="importingEmail()"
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
        <input
          type="text"
          [ngModel]="searchQuery()"
          (ngModelChange)="searchQuery.set($event)"
          placeholder="Search name, email, skill..."
          class="rounded-lg border border-slate-200 px-3 py-2 text-xs"
        />
        <select
          [ngModel]="jobFilter()"
          (ngModelChange)="jobFilter.set($event)"
          class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
        >
          <option value="all">All Jobs</option>
          @for (job of jobs; track job.id) {
            <option [value]="job.id">{{ job.code }} · {{ job.title }}</option>
          }
        </select>
        <select
          [ngModel]="stageFilter()"
          (ngModelChange)="stageFilter.set($event)"
          class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
        >
          <option value="all">All Stages</option>
          @for (st of stages; track st) {
            <option [value]="st">{{ st }}</option>
          }
        </select>
        <button
          type="button"
          (click)="refresh.emit()"
          class="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {{ loading ? 'Refreshing...' : 'Refresh List' }}
        </button>
      </div>

      <!-- Candidates Table -->
      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white">
        @if (filteredCandidates().length === 0) {
          <div class="p-10 text-center text-xs text-slate-500">
            No candidates yet. Capture a candidate from the Sandbox Board or import an application email.
          </div>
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
                      @if (cand.resume) {
                        <a
                          [href]="'/api/candidates/' + cand.id + '/resume'"
                          class="font-semibold text-indigo-600 hover:underline"
                          target="_blank"
                        >
                          {{ cand.resume.fileName }}
                        </a>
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
  @Output() openSandboxCapture = new EventEmitter<void>();

  readonly stages = CANDIDATE_STAGES;
  readonly sampleEmail = SAMPLE_RAW_EML;
  readonly searchQuery = signal('');
  readonly jobFilter = signal('all');
  readonly stageFilter = signal('all');
  readonly showEmailImporter = signal(false);
  readonly importingEmail = signal(false);
  readonly emailFeedback = signal<string | null>(null);

  rawEmail = SAMPLE_RAW_EML;

  sourceLabel(source: CandidateRecord['sourcePlatform']): string {
    return CANDIDATE_SOURCE_LABELS[source] || source;
  }

  filteredCandidates(): CandidateRecord[] {
    const q = this.searchQuery().trim().toLowerCase();
    const jobId = this.jobFilter();
    const stage = this.stageFilter();
    return this.candidates.filter((c) => {
      const matchesJob = jobId === 'all' || c.applications.some((a) => a.jobId === jobId);
      const matchesStage = stage === 'all' || c.applications.some((a) => a.stage === stage);
      const matchesQ =
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q) ||
        c.skills.some((s) => s.toLowerCase().includes(q));
      return matchesJob && matchesStage && matchesQ;
    });
  }

  async changeStage(candidateId: string, jobId: string, stage: CandidateStage): Promise<void> {
    const updated = await this.atsApi.updateCandidateStage({ candidateId, jobId, stage });
    this.candidateUpdated.emit(updated);
  }

  async runEmailImport(): Promise<void> {
    if (!this.rawEmail.trim()) return;
    this.importingEmail.set(true);
    this.emailFeedback.set(null);
    try {
      const res = await this.atsApi.importCandidateEmail({ rawEmail: this.rawEmail });
      this.emailFeedback.set(res.log.message);
      this.emailImported.emit();
    } catch (err) {
      this.emailFeedback.set(err instanceof Error ? err.message : 'Email import failed.');
    } finally {
      this.importingEmail.set(false);
    }
  }
}
