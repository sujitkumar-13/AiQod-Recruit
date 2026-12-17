import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CANDIDATE_SOURCE_LABELS,
  CANDIDATE_STAGES,
  type CandidateRecord,
  type CandidateStage,
  type DuplicateCheckResult,
  type ExtractedCandidateDraft,
  type JobRequisition,
  type ResumeUploadPayload,
} from '@yourats/shared';
import { AtsApiService } from '../../core/services/ats-api.service';

@Component({
  selector: 'app-candidate-capture-preview-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (isOpen && draft) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
        <div
          class="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 class="text-base font-bold text-slate-900">Save Candidate to AiQod ATS</h2>
              <p class="text-xs text-slate-500">
                Source: {{ sourceLabel() }} · Explicit recruiter capture
              </p>
            </div>
            <button
              type="button"
              (click)="closeModal.emit()"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <div class="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
            @if (draft.policyNote) {
              <div class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                {{ draft.policyNote }}
              </div>
            }

            @if (duplicateResult(); as dup) {
              @if (dup.status !== 'none') {
                <div class="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-indigo-900">
                  <div class="font-bold">
                    {{ dup.status === 'exact_match' ? 'Existing Candidate Found' : 'Possible Duplicate Conflict' }}
                  </div>
                  <div class="mt-0.5">{{ dup.reason }}</div>
                  <div class="mt-2 flex gap-3">
                    <label class="flex items-center gap-1 cursor-pointer">
                      <input type="radio" name="dupRes" value="merge" [(ngModel)]="resolution" />
                      <span>Merge &amp; update</span>
                    </label>
                    <label class="flex items-center gap-1 cursor-pointer">
                      <input type="radio" name="dupRes" value="create_new" [(ngModel)]="resolution" />
                      <span>Create separate record</span>
                    </label>
                  </div>
                </div>
              }
            }

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700">Full Name *</label>
                <input
                  type="text"
                  [(ngModel)]="fullName"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  [(ngModel)]="email"
                  (blur)="runDuplicateCheck()"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Phone</label>
                <input
                  type="text"
                  [(ngModel)]="phone"
                  (blur)="runDuplicateCheck()"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Current Title</label>
                <input
                  type="text"
                  [(ngModel)]="currentTitle"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div class="sm:col-span-2">
                <label class="block font-semibold text-slate-700">Profile URL (optional)</label>
                <input
                  type="url"
                  [(ngModel)]="profileUrl"
                  placeholder="https://www.linkedin.com/in/..."
                  class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
            </div>

            <div>
              <label class="block font-semibold text-slate-700">Skills (comma separated)</label>
              <input
                type="text"
                [(ngModel)]="skillsText"
                class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
              />
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700">Add to Job *</label>
                <select
                  [(ngModel)]="targetJobId"
                  class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  @for (job of jobs; track job.id) {
                    <option [value]="job.id">{{ job.code }} · {{ job.title }}</option>
                  }
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Stage</label>
                <select
                  [(ngModel)]="stage"
                  class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  @for (st of stages; track st) {
                    <option [value]="st">{{ st }}</option>
                  }
                </select>
              </div>
            </div>

            <div>
              <label class="block font-semibold text-slate-700">Attach Resume (optional override)</label>
              <input type="file" (change)="onFileSelected($event)" class="mt-1 block w-full text-xs" />
              @if (resumeUpload()) {
                <div class="mt-1 text-[11px] font-medium text-emerald-700">
                  Ready: {{ resumeUpload()?.fileName }}
                </div>
              }
            </div>

            @if (errorMsg()) {
              <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                {{ errorMsg() }}
              </div>
            }
          </div>

          <div class="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
            <button
              type="button"
              (click)="closeModal.emit()"
              class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              [disabled]="saving()"
              (click)="save()"
              class="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {{ saving() ? 'Saving...' : 'Save Candidate' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class CandidateCapturePreviewModalComponent implements OnChanges {
  private readonly atsApi = inject(AtsApiService);

  @Input() isOpen = false;
  @Input() draft: ExtractedCandidateDraft | null = null;
  @Input() initialResume: ResumeUploadPayload | null = null;
  @Input() jobs: JobRequisition[] = [];
  @Input() defaultJobId = '';

  @Output() closeModal = new EventEmitter<void>();
  @Output() saved = new EventEmitter<{ candidate: CandidateRecord; action: 'created' | 'updated' }>();

  readonly stages = CANDIDATE_STAGES;
  readonly duplicateResult = signal<DuplicateCheckResult | null>(null);
  readonly resumeUpload = signal<ResumeUploadPayload | null>(null);
  readonly saving = signal(false);
  readonly errorMsg = signal<string | null>(null);

  fullName = '';
  email = '';
  phone = '';
  profileUrl = '';
  currentTitle = '';
  skillsText = '';
  targetJobId = '';
  stage: CandidateStage = 'Sourced';
  resolution: 'auto' | 'merge' | 'create_new' = 'auto';

  ngOnChanges(): void {
    if (!this.isOpen || !this.draft) return;
    this.fullName = this.draft.fullName;
    this.email = this.draft.email;
    this.phone = this.draft.phone;
    this.profileUrl = this.draft.profileUrl;
    this.currentTitle = this.draft.currentTitle;
    this.skillsText = this.draft.skills.join(', ');
    this.targetJobId = this.defaultJobId || this.jobs[0]?.id || '';
    this.stage = 'Sourced';
    this.resolution = 'auto';
    this.resumeUpload.set(this.initialResume);
    this.errorMsg.set(null);
    void this.runDuplicateCheck();
  }

  sourceLabel(): string {
    if (!this.draft) return 'Manual';
    return CANDIDATE_SOURCE_LABELS[this.draft.sourcePlatform] || this.draft.sourcePlatform;
  }

  async runDuplicateCheck(): Promise<void> {
    if (!this.draft) return;
    try {
      const res = await this.atsApi.checkCandidateDuplicate({
        fullName: this.fullName,
        email: this.email || undefined,
        phone: this.phone || undefined,
        profileUrl: this.draft.profileUrl || undefined,
      });
      this.duplicateResult.set(res);
      if (res.status === 'exact_match') {
        this.resolution = 'merge';
      }
    } catch {
      // Ignore transient check failure
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      this.resumeUpload.set({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        contentBase64: idx >= 0 ? result.slice(idx + 1) : result,
      });
    };
    reader.readAsDataURL(file);
  }

  async save(): Promise<void> {
    if (!this.draft) return;
    this.saving.set(true);
    this.errorMsg.set(null);
    try {
      const { token } = await this.atsApi.issueCaptureSessionToken();
      const skills = this.skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await this.atsApi.captureCandidate({
        token,
        fullName: this.fullName.trim(),
        email: this.email.trim() || null,
        phone: this.phone.trim() || null,
        profileUrl: this.profileUrl.trim() || null,
        currentTitle: this.currentTitle.trim() || null,
        experienceSummary: this.draft.experienceSummary || null,
        skills,
        sourcePlatform: this.draft.sourcePlatform,
        jobId: this.targetJobId,
        stage: this.stage,
        resume: this.resumeUpload(),
        resolution: this.resolution,
      });
      this.saved.emit({ candidate: res.candidate, action: res.action });
      this.closeModal.emit();
    } catch (err) {
      this.errorMsg.set(err instanceof Error ? err.message : 'Unable to save candidate.');
    } finally {
      this.saving.set(false);
    }
  }
}
