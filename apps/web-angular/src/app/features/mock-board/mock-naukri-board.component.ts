import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  extractCandidateFromDocument,
  type BoardAdapterConfig,
  type BoardSessionStatus,
  type CandidateRecord,
  type CandidateSourcePlatform,
  type ExtractedCandidateDraft,
  type JobRequisition,
  type ResumeUploadPayload,
} from '@yourats/shared';
import { CandidateCapturePreviewModalComponent } from '../candidates/candidate-capture-preview-modal.component';

interface SandboxCandidateSample {
  id: string;
  label: string;
  fullName: string;
  email: string;
  phone: string;
  currentTitle: string;
  experienceSummary: string;
  skills: string[];
  profilePath: string;
  resumeFileName: string | null;
  resumeText: string | null;
}

const SAMPLE_CANDIDATES: SandboxCandidateSample[] = [
  {
    id: 'full-profile',
    label: 'Priya Nair (Complete + Resume)',
    fullName: 'Priya Nair',
    email: 'priya.nair@example.com',
    phone: '+91-98765-43210',
    currentTitle: 'Senior Backend Engineer at CloudPulse',
    experienceSummary: '6 Years · Bengaluru, Karnataka',
    skills: ['TypeScript', 'Node.js', 'PostgreSQL', 'REST APIs', 'Angular'],
    profilePath: 'priya-nair-9021',
    resumeFileName: 'Priya_Nair_Resume.txt',
    resumeText:
      'PRIYA NAIR\nSenior Backend Engineer\nEmail: priya.nair@example.com | Phone: +91-98765-43210\nExperience: 6 Years\nSkills: TypeScript, Node.js, PostgreSQL, REST APIs, Angular',
  },
  {
    id: 'partial-profile',
    label: 'Arjun Mehta (Partial / Masked Contact)',
    fullName: 'Arjun Mehta',
    email: '',
    phone: '',
    currentTitle: 'Staff Platform Architect',
    experienceSummary: '9 Years · Mumbai, Maharashtra',
    skills: ['Kubernetes', 'Go', 'Kafka', 'AWS'],
    profilePath: 'arjun-mehta-4410',
    resumeFileName: null,
    resumeText: null,
  },
];

@Component({
  selector: 'app-mock-naukri-board',
  standalone: true,
  imports: [CommonModule, FormsModule, CandidateCapturePreviewModalComponent],
  template: `
    <div class="space-y-5">
      <!-- Sandbox Banner -->
      <div class="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div class="flex items-center gap-2">
            <span class="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
              CONTROLLED SANDBOX
            </span>
            <h2 class="text-base font-bold text-slate-900">
              {{ adapter?.displayName || 'Job Board Sandbox Portal' }}
            </h2>
          </div>
          <p class="mt-0.5 text-xs text-slate-500">
            Simulates external board login, dynamic form filling (never auto-publishes), and one-click candidate capture.
          </p>
        </div>

        <div class="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            (click)="boardTab.set('post')"
            [class]="
              boardTab() === 'post'
                ? 'rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white'
                : 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700'
            "
          >
            Employer Post Form
          </button>
          <button
            type="button"
            (click)="boardTab.set('capture')"
            [class]="
              boardTab() === 'capture'
                ? 'rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white'
                : 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700'
            "
          >
            Candidate Profile View
          </button>
        </div>
      </div>

      @if (boardTab() === 'post') {
        @if (!isAuthenticated()) {
          <!-- Simulated Board Login Screen (detected by loginDetection selectors) -->
          <div
            data-board-login-form="true"
            class="mx-auto max-w-md rounded-xl border border-amber-200 bg-white p-6 shadow-xs space-y-4"
          >
            <h3 class="text-base font-bold text-slate-900">
              Sign in to {{ adapter?.shortName || 'Board' }} Employer Account
            </h3>
            <p class="text-xs text-slate-600">
              The ATS never stores your password. Sign in directly here, then click Resume Fill.
            </p>
            <div>
              <label class="block text-xs font-semibold text-slate-700">Employer Email</label>
              <input
                id="naukri-login-email"
                type="email"
                [(ngModel)]="loginEmail"
                class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              (click)="handleLogin()"
              class="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Sign In to Sandbox Board
            </button>
          </div>
        } @else if (publishedJobId()) {
          <!-- Published Success State (detected by successDetection selectors) -->
          <div
            data-board-authenticated="true"
            data-board-published="true"
            [attr.data-published-job-url]="'/mock-board/' + boardId + '?publishedJobId=' + publishedJobId()"
            class="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-3"
          >
            <h3 class="text-lg font-bold text-emerald-900">
              Job Published Manually on {{ adapter?.shortName || 'Board' }}!
            </h3>
            <p class="text-xs text-emerald-800">
              Listing ID: <span class="font-mono font-bold">{{ publishedJobId() }}</span>
            </p>
            <button
              type="button"
              (click)="publishedJobId.set(null)"
              class="rounded-lg border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-800"
            >
              Reset Form for Another Test
            </button>
          </div>
        } @else {
          <!-- Posting Form matching adapter selectors -->
          <form
            id="naukri-post-job-form"
            data-board-authenticated="true"
            (submit)="handleManualPublish($event)"
            class="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs"
          >
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 class="text-sm font-bold text-slate-900">
                  Post a Job · {{ adapter?.displayName }}
                </h3>
                <span class="text-[11px] text-slate-500">
                  Signed in as {{ session?.accountLabel || loginEmail }}
                </span>
              </div>
              <button
                type="button"
                (click)="handleLogout()"
                class="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
              >
                Sign out
              </button>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700" for="nb-job-title">Job Title *</label>
                <input id="nb-job-title" name="jobTitle" type="text" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-company-name">Company Name *</label>
                <input id="nb-company-name" name="companyName" type="text" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-employment-type">Employment Type *</label>
                <select id="nb-employment-type" name="employmentType" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Select...</option>
                  <option value="full_time">Full-time</option>
                  <option value="part_time">Part-time</option>
                  <option value="contract">Contract</option>
                  <option value="internship">Internship</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-work-mode">Work Mode *</label>
                <select id="nb-work-mode" name="workMode" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Select...</option>
                  <option value="onsite">Onsite</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="remote">Remote</option>
                </select>
              </div>
              <div class="relative">
                <label class="block font-semibold text-slate-700" for="nb-location-typeahead">Job Location *</label>
                <input
                  id="nb-location-typeahead"
                  type="text"
                  (input)="onLocationInput($event)"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                @if (locationSuggestions().length > 0) {
                  <div class="mt-1 rounded-lg border border-slate-200 bg-white shadow-md">
                    @for (city of locationSuggestions(); track city) {
                      <button
                        type="button"
                        data-location-option="true"
                        (click)="pickLocation(city)"
                        class="block w-full px-3 py-1.5 text-left hover:bg-indigo-50"
                      >
                        {{ city }}
                      </button>
                    }
                  </div>
                }
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-experience-band">Experience Band *</label>
                <select id="nb-experience-band" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Select...</option>
                  <option value="0-2">0 - 2 Years</option>
                  <option value="2-5">2 - 5 Years</option>
                  <option value="5-8">5 - 8 Years</option>
                  <option value="8-12">8 - 12 Years</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-salary-range">Salary Range *</label>
                <input id="nb-salary-range" type="text" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-skills-input">Key Skills *</label>
                <input id="nb-skills-input" type="text" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
            </div>

            <div>
              <label class="block font-semibold text-slate-700" for="nb-description-editor">Role Overview (Rich Text) *</label>
              <div
                id="nb-description-editor"
                contenteditable="true"
                class="mt-1 min-h-[90px] rounded-lg border border-slate-300 p-3 focus:outline-indigo-500"
              ></div>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700" for="nb-responsibilities">Key Responsibilities</label>
                <textarea id="nb-responsibilities" rows="3" class="mt-1 w-full rounded-lg border border-slate-300 p-2.5"></textarea>
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-qualifications">Qualifications</label>
                <textarea id="nb-qualifications" rows="3" class="mt-1 w-full rounded-lg border border-slate-300 p-2.5"></textarea>
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-benefits">Perks &amp; Benefits</label>
                <textarea id="nb-benefits" rows="2" class="mt-1 w-full rounded-lg border border-slate-300 p-2.5"></textarea>
              </div>
              <div>
                <label class="block font-semibold text-slate-700" for="nb-recruiter-email">Recruiter Email</label>
                <input id="nb-recruiter-email" type="email" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
            </div>

            <div>
              <label class="block font-semibold text-slate-700" for="nb-application-url">External Apply URL (?src=...)</label>
              <input id="nb-application-url" type="url" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </div>

            <div class="flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                data-board-publish-button="true"
                class="rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                Publish Job (Manual Recruiter Action)
              </button>
            </div>
          </form>
        }
      } @else {
        <!-- Simulated Candidate Profile Page for One-Click Capture Testing -->
        <div class="space-y-4">
          <div class="flex flex-wrap gap-2">
            @for (sample of samples; track sample.id) {
              <button
                type="button"
                (click)="selectedSampleId.set(sample.id)"
                [class]="
                  selectedSampleId() === sample.id
                    ? 'rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white'
                    : 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700'
                "
              >
                {{ sample.label }}
              </button>
            }
          </div>

          @if (currentSample(); as sample) {
            <div
              data-candidate-profile="true"
              [attr.data-candidate-platform]="platformFromBoard()"
              class="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
            >
              <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 class="candidate-name text-lg font-bold text-slate-900">{{ sample.fullName }}</h3>
                  <div class="designation text-xs font-medium text-slate-600">{{ sample.currentTitle }}</div>
                  <div class="experience-value mt-1 text-xs text-slate-500">{{ sample.experienceSummary }}</div>
                </div>
                <button
                  type="button"
                  (click)="triggerCapture()"
                  class="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  + Save to YourATS
                </button>
              </div>

              <div class="flex flex-wrap gap-3 text-xs">
                @if (sample.email) {
                  <a [href]="'mailto:' + sample.email" class="text-indigo-600 underline">{{ sample.email }}</a>
                }
                @if (sample.phone) {
                  <a [href]="'tel:' + sample.phone" class="text-indigo-600 underline">{{ sample.phone }}</a>
                }
              </div>

              <div class="flex flex-wrap gap-1.5">
                @for (skill of sample.skills; track skill) {
                  <span class="skill-chip rounded bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{{ skill }}</span>
                }
              </div>
            </div>
          }
        </div>
      }

      <app-candidate-capture-preview-modal
        [isOpen]="captureModalOpen()"
        [draft]="capturedDraft()"
        [initialResume]="capturedResume()"
        [jobs]="jobs"
        [defaultJobId]="firstJobId()"
        (closeModal)="captureModalOpen.set(false)"
        (saved)="candidateCaptured.emit($event)"
      />
    </div>
  `,
})
export class MockNaukriBoardComponent implements OnChanges {
  @Input() boardId = 'naukri-sandbox';
  @Input() adapter: BoardAdapterConfig | undefined;
  @Input() session: BoardSessionStatus | undefined;
  @Input() jobs: JobRequisition[] = [];
  @Input() initialViewMode: 'post' | 'capture' = 'post';

  @Output() toggleSession = new EventEmitter<{
    boardId: string;
    isAuthenticated: boolean;
    accountLabel?: string;
  }>();
  @Output() formMountedOrSessionChanged = new EventEmitter<void>();
  @Output() candidateCaptured = new EventEmitter<{
    candidate: CandidateRecord;
    action: 'created' | 'updated';
  }>();

  readonly boardTab = signal<'post' | 'capture'>('post');
  readonly publishedJobId = signal<string | null>(null);
  readonly locationSuggestions = signal<string[]>([]);
  readonly selectedSampleId = signal('full-profile');
  readonly captureModalOpen = signal(false);
  readonly capturedDraft = signal<ExtractedCandidateDraft | null>(null);
  readonly capturedResume = signal<ResumeUploadPayload | null>(null);

  readonly samples = SAMPLE_CANDIDATES;
  loginEmail = 'recruiter@aetheris.example.com';

  ngOnChanges(): void {
    this.boardTab.set(this.initialViewMode);
  }

  firstJobId(): string {
    return this.jobs[0]?.id ?? '';
  }

  isAuthenticated(): boolean {
    return Boolean(this.session?.isAuthenticated);
  }

  handleLogin(): void {
    this.toggleSession.emit({
      boardId: this.boardId,
      isAuthenticated: true,
      accountLabel: this.loginEmail,
    });
    setTimeout(() => this.formMountedOrSessionChanged.emit(), 60);
  }

  handleLogout(): void {
    this.toggleSession.emit({ boardId: this.boardId, isAuthenticated: false });
  }

  onLocationInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value.trim().toLowerCase();
    const cities = [
      'Bengaluru, Karnataka',
      'Mumbai, Maharashtra',
      'Pune, Maharashtra',
      'Hyderabad, Telangana',
      'Gurugram, Haryana',
    ];
    this.locationSuggestions.set(
      val ? cities.filter((c) => c.toLowerCase().includes(val)) : []
    );
  }

  pickLocation(city: string): void {
    const input = document.getElementById('nb-location-typeahead') as HTMLInputElement | null;
    if (input) input.value = city;
    this.locationSuggestions.set([]);
  }

  handleManualPublish(event: Event): void {
    event.preventDefault();
    const randomId = `${(this.adapter?.shortName || 'JOB').toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`;
    this.publishedJobId.set(randomId);
  }

  currentSample(): SandboxCandidateSample {
    return this.samples.find((s) => s.id === this.selectedSampleId()) ?? this.samples[0];
  }

  platformFromBoard(): CandidateSourcePlatform {
    if (this.boardId.includes('linkedin')) return 'linkedin';
    if (this.boardId.includes('indeed')) return 'indeed';
    if (this.boardId.includes('internshala')) return 'internshala';
    if (this.boardId.includes('unstop')) return 'unstop';
    return 'naukri';
  }

  triggerCapture(): void {
    const sample = this.currentSample();
    const draft = extractCandidateFromDocument(
      document,
      `https://www.${this.platformFromBoard()}.com/in/${sample.profilePath}`
    );
    this.capturedDraft.set(draft);
    if (sample.resumeFileName && sample.resumeText) {
      this.capturedResume.set({
        fileName: sample.resumeFileName,
        mimeType: 'text/plain',
        contentBase64: btoa(sample.resumeText),
      });
    } else {
      this.capturedResume.set(null);
    }
    this.captureModalOpen.set(true);
  }
}
