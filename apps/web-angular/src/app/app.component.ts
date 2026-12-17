import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import type {
  BoardAdapterConfig,
  BoardSessionStatus,
  CandidateRecord,
  EmailImportLog,
  ExtractedCandidateDraft,
  JobRequisition,
  PostingQueueItem,
  PostingQueueState,
  PostingRun,
  UserPublic,
} from '@yourats/shared';
import { AtsApiService, getStoredUserToken } from './core/services/ats-api.service';
import {
  ExtensionBridgeService,
  type ActiveRunContext,
  type ExtensionConnectionMode,
} from './core/services/extension-bridge.service';
import { AdapterRegistryComponent, type TelemetryAlertSummary } from './features/adapters/adapter-registry.component';
import { AuthComponent } from './features/auth/auth.component';
import { CandidateCapturePreviewModalComponent } from './features/candidates/candidate-capture-preview-modal.component';
import { CandidatesPipelineComponent } from './features/candidates/candidates-pipeline.component';
import { PostingHistoryComponent } from './features/history/posting-history.component';
import { JobDetailsComponent } from './features/jobs/job-details.component';
import { JobFormModalComponent } from './features/jobs/job-form-modal.component';
import { PostToBoardsModalComponent } from './features/jobs/post-to-boards-modal.component';
import { PostingProgressPanelComponent } from './features/jobs/posting-progress-panel.component';
import { ConfirmDialogComponent } from './shared/components/confirm-dialog.component';

type WorkspaceTab = 'requisitions' | 'candidates' | 'history' | 'adapters';

const SIDEBAR_STORAGE_KEY = 'aiqod_sidebar_collapsed';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    AuthComponent,
    JobDetailsComponent,
    JobFormModalComponent,
    PostToBoardsModalComponent,
    PostingProgressPanelComponent,
    CandidatesPipelineComponent,
    CandidateCapturePreviewModalComponent,
    PostingHistoryComponent,
    AdapterRegistryComponent,
    ConfirmDialogComponent,
  ],
  template: `
    @if (authChecking()) {
      <div class="min-h-screen bg-[#0F172A] flex items-center justify-center text-xs font-semibold text-slate-300">
        Loading workspace...
      </div>
    } @else if (!currentUser()) {
      <app-auth (authenticated)="onAuthenticated($event)" />
    } @else {
      <div class="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
        <!-- Mobile Top Header -->
        <header class="flex items-center justify-between bg-[#0F172A] px-4 py-3 text-white lg:hidden">
          <div class="flex items-center gap-2.5">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true" class="shrink-0">
              <rect width="28" height="28" rx="7" fill="#3B5BDB" />
              <path d="M14 6.5L20.5 19.5H17.3L16 16.7H12L10.7 19.5H7.5L14 6.5ZM14 10.6L12.8 14.1H15.2L14 10.6Z" fill="#FFFFFF" />
              <circle cx="20.5" cy="8.5" r="2" fill="#38BDF8" />
            </svg>
            <span class="text-[15px] font-bold tracking-tight">AiQod Recruit</span>
          </div>
          <button
            type="button"
            (click)="mobileMenuOpen.set(!mobileMenuOpen())"
            aria-label="Toggle navigation menu"
            class="rounded-lg border border-white/15 p-2 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              @if (mobileMenuOpen()) {
                <path d="M18 6 6 18" /><path d="m6 6 12 12" />
              } @else {
                <line x1="4" x2="20" y1="6" y2="6" /><line x1="4" x2="20" y1="12" y2="12" /><line x1="4" x2="20" y1="18" y2="18" />
              }
            </svg>
          </button>
        </header>

        <!-- Mobile Backdrop -->
        @if (mobileMenuOpen()) {
          <div
            class="fixed inset-0 z-30 bg-slate-950/60 lg:hidden"
            (click)="mobileMenuOpen.set(false)"
          ></div>
        }

        <!-- Left Dark Sidebar -->
        <aside
          [class]="
            (mobileMenuOpen() ? 'translate-x-0 ' : '-translate-x-full lg:translate-x-0 ') +
            (sidebarCollapsed() ? 'lg:w-[76px] ' : 'lg:w-64 ') +
            'fixed inset-y-0 left-0 z-40 w-64 shrink-0 bg-[#0F172A] text-slate-200 flex flex-col justify-between border-r border-white/10 transition-all duration-200 lg:sticky lg:top-0 lg:h-screen'
          "
        >
          <div class="flex flex-col min-h-0 flex-1 overflow-y-auto">
            <!-- Brand Header -->
            <div
              [class]="
                sidebarCollapsed()
                  ? 'flex items-center justify-center border-b border-white/10 px-3 py-4'
                  : 'flex items-center justify-between border-b border-white/10 px-4 py-4'
              "
            >
              @if (!sidebarCollapsed()) {
                <div class="flex items-center gap-2.5 min-w-0">
                  <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true" class="shrink-0">
                    <rect width="28" height="28" rx="7" fill="#3B5BDB" />
                    <path d="M14 6.5L20.5 19.5H17.3L16 16.7H12L10.7 19.5H7.5L14 6.5ZM14 10.6L12.8 14.1H15.2L14 10.6Z" fill="#FFFFFF" />
                    <circle cx="20.5" cy="8.5" r="2" fill="#38BDF8" />
                  </svg>
                  <span class="truncate text-[15px] font-bold tracking-tight text-white">AiQod Recruit</span>
                </div>
              }
              <button
                type="button"
                (click)="toggleSidebar()"
                [title]="sidebarCollapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
                class="hidden lg:inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
              >
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect width="18" height="18" x="3" y="3" rx="2" />
                  <path d="M9 3v18" />
                  @if (sidebarCollapsed()) {
                    <path d="m14 9 3 3-3 3" />
                  } @else {
                    <path d="m16 15-3-3 3-3" />
                  }
                </svg>
              </button>
            </div>

            <!-- Navigation Groups -->
            <nav class="flex-1 px-3 py-5 space-y-6">
              <div>
                @if (!sidebarCollapsed()) {
                  <div class="px-3 mb-2 text-xs font-medium text-slate-400">Recruiting</div>
                }
                <div class="space-y-1">
                  <button
                    type="button"
                    (click)="selectTab('requisitions')"
                    [title]="sidebarCollapsed() ? 'Job Requisitions' : ''"
                    [class]="navBtnClass('requisitions')"
                  >
                    <svg class="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                      <rect width="20" height="14" x="2" y="6" rx="2" />
                    </svg>
                    @if (!sidebarCollapsed()) {
                      <span class="truncate">Job Requisitions</span>
                    }
                  </button>

                  <button
                    type="button"
                    (click)="selectTab('candidates')"
                    [title]="sidebarCollapsed() ? 'Candidates' : ''"
                    [class]="navBtnClass('candidates')"
                  >
                    <svg class="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                    @if (!sidebarCollapsed()) {
                      <span class="truncate">Candidates</span>
                    }
                  </button>

                  <button
                    type="button"
                    (click)="selectTab('history')"
                    [title]="sidebarCollapsed() ? 'Posting History' : ''"
                    [class]="navBtnClass('history')"
                  >
                    <svg class="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                      <path d="M3 3v5h5" />
                      <path d="M12 7v5l4 2" />
                    </svg>
                    @if (!sidebarCollapsed()) {
                      <span class="truncate">Posting History</span>
                    }
                  </button>
                </div>
              </div>

              <div>
                @if (!sidebarCollapsed()) {
                  <div class="px-3 mb-2 text-xs font-medium text-slate-400">Job Boards</div>
                }
                <div class="space-y-1">
                  <button
                    type="button"
                    (click)="selectTab('adapters')"
                    [title]="sidebarCollapsed() ? 'Board Adapters' : ''"
                    [class]="navBtnClass('adapters')"
                  >
                    <svg class="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
                      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
                      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
                    </svg>
                    @if (!sidebarCollapsed()) {
                      <span class="truncate">Board Adapters</span>
                    }
                  </button>
                </div>
              </div>
            </nav>
          </div>

          <!-- Bottom Log Out Footer -->
          <div class="border-t border-white/10 p-4">
            <button
              type="button"
              (click)="logoutConfirmOpen.set(true)"
              [title]="sidebarCollapsed() ? 'Log Out' : ''"
              class="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/5 hover:text-white transition-colors"
            >
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" x2="9" y1="12" y2="12" />
              </svg>
              @if (!sidebarCollapsed()) {
                <span>Log Out</span>
              }
            </button>
          </div>
        </aside>

        <!-- Main Workspace -->
        <div class="flex-1 min-w-0 flex flex-col">
          <!-- Slim Top Utility Bar -->
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6 text-xs">
            <div class="flex items-center gap-2">
              <span class="font-semibold text-slate-800">{{ activeTabLabel() }}</span>
              <span class="text-slate-300">·</span>
              <span class="text-slate-500">
                {{ currentUser()?.companyName }} ({{ currentUser()?.email }})
              </span>
            </div>
            <div class="flex items-center gap-2.5">
              <span
                [class]="
                  extensionDetected()
                    ? 'inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700'
                    : 'inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800'
                "
              >
                <span [class]="extensionDetected() ? 'h-1.5 w-1.5 rounded-full bg-emerald-600' : 'h-1.5 w-1.5 rounded-full bg-amber-500'"></span>
                {{ extensionDetected() ? 'Extension Connected' : 'Extension Not Detected' }}
              </span>
              <button
                type="button"
                (click)="recheckExtension()"
                class="rounded-md border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50"
              >
                Check Extension
              </button>
            </div>
          </div>

          <main class="flex-1 min-w-0 p-4 sm:p-6 space-y-5">
            @if (toastMessage(); as msg) {
              <div class="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-900">
                <span>{{ msg }}</span>
                <button type="button" (click)="toastMessage.set(null)" class="text-indigo-600">✕</button>
              </div>
            }

            @if (activeContext(); as ctx) {
              <app-posting-progress-panel
                [run]="ctx.run"
                [queue]="postingQueue()"
                [runMode]="ctx.mode"
                [compact]="progressCompact()"
                (toggleCompact)="progressCompact.set(!progressCompact())"
                (resumeAfterLogin)="resumeOrRefillActive()"
                (retryFill)="resumeOrRefillActive()"
                (confirmManualPublish)="confirmManualPublish($event)"
                (openBoardView)="openBoardPortalUrl(ctx.run.boardId)"
                (advanceQueue)="advanceQueue()"
                (skipCurrentBoard)="skipCurrentBoard()"
                (dismiss)="dismissActiveRun()"
              />
            }

            @switch (activeTab()) {
              @case ('requisitions') {
                <app-job-details
                  [jobs]="jobs()"
                  [selectedJobId]="selectedJobId()"
                  [runs]="runs()"
                  [adapters]="adapters()"
                  [sessions]="sessions()"
                  (selectJob)="selectedJobId.set($event)"
                  (openPostModal)="postModalOpen.set(true)"
                  (createJobClicked)="openCreateJobModal()"
                  (editJobClicked)="openEditJobModal($event)"
                  (deleteJobClicked)="handleDeleteJob($event)"
                  (navigateTab)="selectTab($event)"
                />
              }
              @case ('candidates') {
                <app-candidates-pipeline
                  [candidates]="candidates()"
                  [jobs]="jobs()"
                  [emailImports]="emailImports()"
                  [loading]="loading()"
                  (refresh)="refreshAll()"
                  (candidateUpdated)="onCandidateUpdated($event)"
                  (emailImported)="refreshAll()"
                  (addCandidateClicked)="openManualCandidateModal()"
                />
              }
              @case ('history') {
                <app-posting-history
                  [runs]="runs()"
                  [loading]="loading()"
                  (refresh)="refreshAll()"
                  (openPublishedUrl)="handleOpenPublishedUrl($event)"
                  (retryJob)="handleRetryJob($event)"
                />
              }
              @case ('adapters') {
                <app-adapter-registry
                  [adapters]="adapters()"
                  [sessions]="sessions()"
                  [telemetryAlerts]="telemetryAlerts()"
                  [verifyingBoardId]="verifyingBoardId()"
                  [verificationNotice]="verificationNotice()"
                  (connectOnBoard)="openBoardPortalUrl($event)"
                  (verifySession)="handleVerifyBoardSession($event)"
                  (toggleSession)="handleToggleSession($event)"
                  (saveAdapterConfig)="handleSaveAdapterConfig($event)"
                />
              }
            }
          </main>
        </div>

        <app-job-form-modal
          [isOpen]="jobFormModalOpen()"
          [editingJob]="editingJobTarget()"
          [defaultCompanyName]="currentUser()?.companyName || ''"
          (closeModal)="jobFormModalOpen.set(false)"
          (saveJob)="handleSaveJob($event)"
        />

        <app-candidate-capture-preview-modal
          [isOpen]="manualCandidateModalOpen()"
          [draft]="manualCandidateDraft()"
          [jobs]="jobs()"
          [defaultJobId]="selectedJobId()"
          (closeModal)="manualCandidateModalOpen.set(false)"
          (saved)="onCandidateSaved()"
        />

        <app-confirm-dialog
          [open]="logoutConfirmOpen()"
          title="Log Out of AiQod Recruit?"
          description="You will be signed out of your workspace session on this browser."
          confirmLabel="Log Out"
          (cancelled)="logoutConfirmOpen.set(false)"
          (confirmed)="handleLogout()"
        />

        @if (selectedJob(); as job) {
          <app-post-to-boards-modal
            [isOpen]="postModalOpen()"
            [job]="job"
            [adapters]="adapters()"
            [sessions]="sessions()"
            [activeRuns]="runs()"
            [preselectedBoardId]="preselectedBoardId()"
            [extensionDetected]="extensionDetected()"
            [connectionMode]="connectionMode()"
            (changeMode)="connectionMode.set($event)"
            (recheckExtension)="recheckExtension()"
            (openBoardAdapters)="selectTab('adapters')"
            (fixMissingFields)="openEditJobModal(job)"
            (closeModal)="postModalOpen.set(false); preselectedBoardId.set(null)"
            (startPostingQueue)="handleStartPostingQueue($event)"
          />
        }
      </div>
    }
  `,
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly atsApi = inject(AtsApiService);
  private readonly bridge = inject(ExtensionBridgeService);

  readonly authChecking = signal(true);
  readonly currentUser = signal<UserPublic | null>(null);

  readonly activeTab = signal<WorkspaceTab>('requisitions');
  readonly jobs = signal<JobRequisition[]>([]);
  readonly selectedJobId = signal('');
  readonly adapters = signal<BoardAdapterConfig[]>([]);
  readonly sessions = signal<Record<string, BoardSessionStatus>>({});
  readonly runs = signal<PostingRun[]>([]);
  readonly candidates = signal<CandidateRecord[]>([]);
  readonly emailImports = signal<EmailImportLog[]>([]);
  readonly telemetryAlerts = signal<TelemetryAlertSummary[]>([]);
  readonly verifyingBoardId = signal<string | null>(null);
  readonly verificationNotice = signal<{ kind: 'success' | 'warning'; message: string } | null>(null);
  readonly loading = signal(false);
  readonly toastMessage = signal<string | null>(null);

  readonly extensionDetected = signal(false);
  readonly connectionMode = signal<ExtensionConnectionMode>('chrome_extension');
  readonly postModalOpen = signal(false);
  readonly preselectedBoardId = signal<string | null>(null);

  readonly jobFormModalOpen = signal(false);
  readonly editingJobTarget = signal<JobRequisition | null>(null);

  readonly manualCandidateModalOpen = signal(false);
  readonly manualCandidateDraft = signal<ExtractedCandidateDraft | null>(null);

  readonly activeContext = signal<ActiveRunContext | null>(null);
  readonly postingQueue = signal<PostingQueueState | null>(null);
  readonly progressCompact = signal(false);

  readonly mobileMenuOpen = signal(false);
  readonly logoutConfirmOpen = signal(false);
  readonly sidebarCollapsed = signal(
    typeof localStorage !== 'undefined' && localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
  );

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    void this.restoreSession();
    void this.recheckExtension();
    this.pollTimer = setInterval(() => {
      const ctx = this.activeContext();
      if (ctx && ctx.mode === 'chrome_extension' && this.currentUser()) {
        void this.refreshRunsAndSyncActive();
      }
    }, 3000);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.bridge.stopSandboxCoordinator();
  }

  async restoreSession(): Promise<void> {
    if (!getStoredUserToken()) {
      this.authChecking.set(false);
      return;
    }
    try {
      const user = await this.atsApi.fetchMe();
      this.currentUser.set(user);
      await this.refreshAll();
    } catch {
      this.atsApi.logout();
      this.currentUser.set(null);
    } finally {
      this.authChecking.set(false);
    }
  }

  onAuthenticated(user: UserPublic): void {
    this.currentUser.set(user);
    void this.recheckExtension();
    void this.refreshAll();
  }

  toggleSidebar(): void {
    const next = !this.sidebarCollapsed();
    this.sidebarCollapsed.set(next);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }

  selectTab(tab: WorkspaceTab): void {
    this.activeTab.set(tab);
    this.mobileMenuOpen.set(false);
  }

  activeTabLabel(): string {
    const labels: Record<WorkspaceTab, string> = {
      requisitions: 'Job Requisitions',
      candidates: 'Candidates',
      history: 'Posting History',
      adapters: 'Board Adapters',
    };
    return labels[this.activeTab()];
  }

  navBtnClass(tab: WorkspaceTab): string {
    const base = this.sidebarCollapsed()
      ? 'flex w-full items-center justify-center rounded-xl px-2.5 py-2.5 text-sm font-medium transition-colors'
      : 'flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors';

    return this.activeTab() === tab
      ? `${base} bg-[#3B5BDB] text-white shadow-xs`
      : `${base} text-slate-300 hover:bg-white/5 hover:text-white`;
  }

  handleLogout(): void {
    this.logoutConfirmOpen.set(false);
    this.dismissActiveRun();
    this.atsApi.logout();
    void this.recheckExtension();
    this.currentUser.set(null);
    this.jobs.set([]);
    this.runs.set([]);
    this.candidates.set([]);
    this.emailImports.set([]);
  }

  selectedJob(): JobRequisition | undefined {
    const id = this.selectedJobId();
    return this.jobs().find((j) => j.id === id) ?? this.jobs()[0];
  }

  async refreshAll(): Promise<void> {
    if (!this.currentUser()) return;
    this.loading.set(true);
    try {
      const [jobs, adapters, sessions, runs, candidates, emailImports, telemetryAlerts] = await Promise.all([
        this.atsApi.fetchJobs(),
        this.atsApi.fetchAdapters(),
        this.atsApi.fetchBoardSessions(),
        this.atsApi.fetchPostingRuns(),
        this.atsApi.fetchCandidates(),
        this.atsApi.fetchEmailImports(),
        this.atsApi.fetchTelemetryAlerts().catch(() => []),
      ]);
      this.jobs.set(jobs);
      if (jobs.length > 0 && !jobs.some((j) => j.id === this.selectedJobId())) {
        this.selectedJobId.set(jobs[0].id);
      } else if (jobs.length === 0) {
        this.selectedJobId.set('');
      }
      this.adapters.set(adapters);
      this.sessions.set(sessions);
      this.runs.set(runs);
      this.candidates.set(candidates);
      this.emailImports.set(emailImports);
      this.telemetryAlerts.set(telemetryAlerts);
    } finally {
      this.loading.set(false);
    }
  }

  async refreshRunsAndSyncActive(): Promise<void> {
    const runs = await this.atsApi.fetchPostingRuns();
    this.runs.set(runs);
    const ctx = this.activeContext();
    if (!ctx) return;
    const latest = runs.find((r) => r.runId === ctx.run.runId);
    if (latest) {
      this.activeContext.set({ ...ctx, run: latest });
    }
  }

  async recheckExtension(): Promise<void> {
    const found = await this.bridge.detectChromeExtension();
    this.extensionDetected.set(found);
    if (found) {
      this.connectionMode.set('chrome_extension');
    }
  }

  openCreateJobModal(): void {
    this.editingJobTarget.set(null);
    this.jobFormModalOpen.set(true);
  }

  openEditJobModal(job: JobRequisition): void {
    this.editingJobTarget.set(job);
    this.jobFormModalOpen.set(true);
  }

  async handleSaveJob(payload: Partial<JobRequisition>): Promise<void> {
    const editing = this.editingJobTarget();
    try {
      if (editing) {
        const updated = await this.atsApi.updateJobFields(editing.id, payload);
        this.jobs.set(this.jobs().map((j) => (j.id === updated.id ? updated : j)));
        this.toastMessage.set(`Updated ${updated.code} (${updated.title}).`);
      } else {
        const created = await this.atsApi.createJob(payload);
        this.jobs.set([created, ...this.jobs()]);
        this.selectedJobId.set(created.id);
        this.toastMessage.set(`Created ${created.code} (${created.title}).`);
      }
      this.jobFormModalOpen.set(false);
      this.editingJobTarget.set(null);
    } catch (err) {
      this.toastMessage.set(err instanceof Error ? err.message : 'Unable to save job requisition.');
    }
  }

  async handleDeleteJob(jobId: string): Promise<void> {
    try {
      await this.atsApi.deleteJob(jobId);
      const remaining = this.jobs().filter((j) => j.id !== jobId);
      this.jobs.set(remaining);
      if (this.selectedJobId() === jobId) {
        this.selectedJobId.set(remaining[0]?.id ?? '');
      }
      this.toastMessage.set('Job requisition deleted.');
    } catch (err) {
      this.toastMessage.set(err instanceof Error ? err.message : 'Unable to delete job requisition.');
    }
  }

  openManualCandidateModal(): void {
    this.manualCandidateDraft.set({
      fullName: '',
      email: '',
      phone: '',
      profileUrl: '',
      currentTitle: '',
      experienceSummary: '',
      skills: [],
      sourcePlatform: 'manual',
      extractedFields: [],
      missingFields: [],
    });
    this.manualCandidateModalOpen.set(true);
  }

  onCandidateSaved(): void {
    this.toastMessage.set('Candidate saved to pipeline.');
    void this.refreshAll();
  }

  async handleSaveAdapterConfig(event: {
    boardId: string;
    patch: Partial<BoardAdapterConfig>;
  }): Promise<void> {
    try {
      const updated = await this.atsApi.updateAdapter(event.boardId, event.patch);
      this.adapters.set(this.adapters().map((a) => (a.boardId === updated.boardId ? updated : a)));
      this.toastMessage.set(`Updated ${updated.shortName} adapter v${updated.version} in MongoDB.`);
    } catch (err) {
      this.toastMessage.set(err instanceof Error ? err.message : 'Unable to save adapter config.');
    }
  }

  async handleVerifyBoardSession(boardId: string): Promise<void> {
    const adapter = this.adapters().find((a) => a.boardId === boardId);
    const label = adapter?.displayName || boardId;
    this.verifyingBoardId.set(boardId);
    this.verificationNotice.set(null);

    try {
      let extReady = this.extensionDetected();
      if (!extReady) {
        extReady = await this.bridge.detectChromeExtension();
        this.extensionDetected.set(extReady);
      }

      if (!extReady) {
        this.verificationNotice.set({
          kind: 'warning',
          message: `Chrome Extension is required to verify your live ${label} login. Load/enable the extension and click Check Extension.`,
        });
        return;
      }

      const result = await this.bridge.verifyBoardSessionWithExtension(
        window.location.origin,
        boardId
      );

      if (result.ok && result.loginState === 'authenticated') {
        await this.handleToggleSession({ boardId, isAuthenticated: true });
        this.verificationNotice.set({
          kind: 'success',
          message: `Verified active login on ${label}. Session is now Connected.`,
        });
      } else {
        await this.handleToggleSession({ boardId, isAuthenticated: false });
        this.verificationNotice.set({
          kind: 'warning',
          message: result.error
            ? `${label} check failed: ${result.error}`
            : `Not signed in on ${label} yet. Complete sign-in in the opened browser tab, then click Verify Session again.`,
        });
      }
    } finally {
      this.verifyingBoardId.set(null);
    }
  }

  async handleToggleSession(event: {
    boardId: string;
    isAuthenticated: boolean;
    accountLabel?: string;
  }): Promise<void> {
    const saved = await this.atsApi.updateBoardSession(event.boardId, {
      isAuthenticated: event.isAuthenticated,
      accountLabel: event.accountLabel,
      mode: 'extension',
    });
    this.sessions.set({ ...this.sessions(), [event.boardId]: saved });
  }

  async handleStartPostingQueue(event: {
    boardIds: string[];
    mode: ExtensionConnectionMode;
    allowDuplicate: boolean;
  }): Promise<void> {
    const job = this.selectedJob();
    if (!job || event.boardIds.length === 0) return;

    const items: PostingQueueItem[] = event.boardIds.map((boardId, idx) => {
      const adapter = this.adapters().find((a) => a.boardId === boardId);
      return {
        boardId,
        boardName: adapter?.displayName || boardId,
        state: idx === 0 ? 'active' : 'queued',
        runId: null,
        publishedUrl: null,
        errorMessage: null,
      };
    });

    this.postingQueue.set({
      queueId: `q-${Date.now()}`,
      jobId: job.id,
      jobTitle: job.title,
      activeIndex: 0,
      items,
    });

    this.postModalOpen.set(false);
    await this.launchBoardAtIndex(0, event.mode, event.allowDuplicate);
  }

  private async launchBoardAtIndex(
    index: number,
    mode: ExtensionConnectionMode,
    allowDuplicate = false
  ): Promise<void> {
    const queue = this.postingQueue();
    if (!queue || !queue.items[index]) return;
    const item = queue.items[index];

    const issued = await this.atsApi.issueExtensionSessionToken({
      jobId: queue.jobId,
      boardId: item.boardId,
      allowDuplicate,
    });

    const ctx: ActiveRunContext = {
      run: issued.run,
      token: issued.token,
      expiresAt: issued.expiresAt,
      mode,
    };
    this.activeContext.set(ctx);
    this.runs.set([issued.run, ...this.runs()]);

    const ack = await this.bridge.sendExtensionStartMessage({
      atsBaseUrl: window.location.origin,
      extensionToken: issued.token,
      tokenExpiresAt: issued.expiresAt,
      jobId: queue.jobId,
      jobTitle: queue.jobTitle,
      boardId: item.boardId,
      runId: issued.run.runId,
    });
    if (!ack.ok) {
      this.toastMessage.set(
        ack.error || 'Chrome Extension did not acknowledge launch. Ensure the extension is loaded.'
      );
    }
  }

  resumeOrRefillActive(): void {
    const ctx = this.activeContext();
    if (!ctx) return;
    window.postMessage(
      {
        source: 'TALONBRIDGE_ATS',
        type: 'ATS_RESUME_AFTER_LOGIN',
        payload: {
          type: 'ATS_RESUME_AFTER_LOGIN',
          requestId: `resume-${Date.now()}`,
          runId: ctx.run.runId,
        },
      },
      window.location.origin
    );
  }

  async confirmManualPublish(publishedUrl?: string): Promise<void> {
    const ctx = this.activeContext();
    if (!ctx) return;
    if (!publishedUrl) {
      this.toastMessage.set('Paste the live published job URL to confirm.');
      return;
    }
    const updated = await this.bridge.syncStatus(ctx, 'published', {
      publishedUrl,
      errorMessage: null,
    });
    this.activeContext.set({ ...ctx, run: updated });
    this.runs.set(this.runs().map((r) => (r.runId === updated.runId ? updated : r)));
  }

  async advanceQueue(): Promise<void> {
    const queue = this.postingQueue();
    if (!queue) return;
    const nextIdx = queue.activeIndex + 1;
    if (nextIdx >= queue.items.length) return;
    this.postingQueue.set({ ...queue, activeIndex: nextIdx });
    await this.launchBoardAtIndex(nextIdx, this.connectionMode());
  }

  async skipCurrentBoard(): Promise<void> {
    await this.advanceQueue();
  }

  dismissActiveRun(): void {
    this.bridge.stopSandboxCoordinator();
    this.activeContext.set(null);
    this.postingQueue.set(null);
  }

  openBoardPortalUrl(boardId: string): void {
    const adapter = this.adapters().find((a) => a.boardId === boardId);
    if (adapter && adapter.postUrl.startsWith('http')) {
      window.open(adapter.postUrl, '_blank', 'noopener,noreferrer');
    } else {
      this.toastMessage.set('Board adapter targets a controlled URL; launch posting via Chrome Extension.');
    }
  }

  handleOpenPublishedUrl(url: string): void {
    if (url.startsWith('http')) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  handleRetryJob(event: { jobId: string; boardId?: string }): void {
    this.selectedJobId.set(event.jobId);
    this.preselectedBoardId.set(event.boardId || null);
    this.selectTab('requisitions');
    this.postModalOpen.set(true);
  }

  onCandidateUpdated(updated: CandidateRecord): void {
    this.candidates.set(this.candidates().map((c) => (c.id === updated.id ? updated : c)));
  }
}
