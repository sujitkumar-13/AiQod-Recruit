import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import type {
  BoardAdapterConfig,
  BoardSessionStatus,
  CandidateRecord,
  EmailImportLog,
  JobRequisition,
  PostingQueueItem,
  PostingQueueState,
  PostingRun,
} from '@yourats/shared';
import { AtsApiService } from './core/services/ats-api.service';
import {
  ExtensionBridgeService,
  type ActiveRunContext,
  type ExtensionConnectionMode,
} from './core/services/extension-bridge.service';
import { AdapterRegistryComponent } from './features/adapters/adapter-registry.component';
import { CandidatesPipelineComponent } from './features/candidates/candidates-pipeline.component';
import { JobDetailsComponent } from './features/jobs/job-details.component';
import { PostToBoardsModalComponent } from './features/jobs/post-to-boards-modal.component';
import { PostingProgressPanelComponent } from './features/jobs/posting-progress-panel.component';
import { MockNaukriBoardComponent } from './features/mock-board/mock-naukri-board.component';
import { PostingHistoryComponent } from './features/history/posting-history.component';

type WorkspaceTab = 'requisitions' | 'candidates' | 'history' | 'mock_board' | 'adapters';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    JobDetailsComponent,
    PostToBoardsModalComponent,
    PostingProgressPanelComponent,
    CandidatesPipelineComponent,
    PostingHistoryComponent,
    AdapterRegistryComponent,
    MockNaukriBoardComponent,
  ],
  template: `
    <div class="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <!-- Left Sidebar -->
      <aside class="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col justify-between">
        <div>
          <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div class="flex items-center gap-2.5">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-extrabold text-white">
                ATS
              </div>
              <div>
                <div class="text-sm font-bold text-slate-900">AiQod Recruit</div>
                <div class="text-[11px] text-slate-500">Angular + Node.js + MV3</div>
              </div>
            </div>
          </div>

          <nav class="p-3 space-y-1 text-xs font-semibold">
            <button
              type="button"
              (click)="activeTab.set('requisitions')"
              [class]="navBtnClass('requisitions')"
            >
              <span>Job Requisitions</span>
              <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                {{ jobs().length }}
              </span>
            </button>

            <button
              type="button"
              (click)="activeTab.set('candidates')"
              [class]="navBtnClass('candidates')"
            >
              <span>Candidates Pipeline</span>
              <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                {{ candidates().length }}
              </span>
            </button>

            <button
              type="button"
              (click)="activeTab.set('history')"
              [class]="navBtnClass('history')"
            >
              <span>Posting Runs</span>
              <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                {{ runs().length }}
              </span>
            </button>

            <button
              type="button"
              (click)="activeTab.set('adapters')"
              [class]="navBtnClass('adapters')"
            >
              <span>Board Adapters</span>
            </button>

            <button
              type="button"
              (click)="openMockBoard('post')"
              [class]="navBtnClass('mock_board')"
            >
              <span>Sandbox Board Portal</span>
            </button>
          </nav>
        </div>

        <div class="border-t border-slate-100 p-4 text-[11px] text-slate-500 space-y-1">
          <div class="flex items-center justify-between">
            <span>Extension Status</span>
            <span [class]="extensionDetected() ? 'font-bold text-emerald-700' : 'font-semibold text-amber-700'">
              {{ extensionDetected() ? 'Connected' : 'Sandbox Ready' }}
            </span>
          </div>
          <button
            type="button"
            (click)="recheckExtension()"
            class="text-indigo-600 font-semibold hover:underline"
          >
            Check Extension
          </button>
        </div>
      </aside>

      <!-- Main Workspace -->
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
            (openBoardView)="openBoardForRun(ctx.run.boardId)"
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
              [externalEditTrigger]="editTrigger()"
              [runs]="runs()"
              [adapters]="adapters()"
              [sessions]="sessions()"
              (selectJob)="selectedJobId.set($event)"
              (openPostModal)="postModalOpen.set(true)"
              (updateJob)="handleUpdateJob($event)"
              (navigateTab)="activeTab.set($event)"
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
              (openSandboxCapture)="openMockBoard('capture')"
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
              (connectOnBoard)="openBoardForRun($event)"
              (toggleSession)="handleToggleSession($event)"
            />
          }
          @case ('mock_board') {
            <app-mock-naukri-board
              [boardId]="mockBoardId()"
              [adapter]="currentMockAdapter()"
              [session]="sessions()[mockBoardId()]"
              [jobs]="jobs()"
              [initialViewMode]="mockBoardMode()"
              (toggleSession)="handleToggleSession($event)"
              (formMountedOrSessionChanged)="runSandboxFillerIfActive()"
              (candidateCaptured)="onCandidateCaptured($event)"
            />
          }
        }
      </main>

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
          (openBoardAdapters)="activeTab.set('adapters')"
          (fixMissingFields)="triggerJobEdit()"
          (closeModal)="postModalOpen.set(false); preselectedBoardId.set(null)"
          (startPostingQueue)="handleStartPostingQueue($event)"
        />
      }
    </div>
  `,
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly atsApi = inject(AtsApiService);
  private readonly bridge = inject(ExtensionBridgeService);

  readonly activeTab = signal<WorkspaceTab>('requisitions');
  readonly jobs = signal<JobRequisition[]>([]);
  readonly selectedJobId = signal('');
  readonly adapters = signal<BoardAdapterConfig[]>([]);
  readonly sessions = signal<Record<string, BoardSessionStatus>>({});
  readonly runs = signal<PostingRun[]>([]);
  readonly candidates = signal<CandidateRecord[]>([]);
  readonly emailImports = signal<EmailImportLog[]>([]);
  readonly loading = signal(false);
  readonly toastMessage = signal<string | null>(null);

  readonly extensionDetected = signal(false);
  readonly connectionMode = signal<ExtensionConnectionMode>('sandbox_bridge');
  readonly postModalOpen = signal(false);
  readonly preselectedBoardId = signal<string | null>(null);
  readonly editTrigger = signal(0);

  readonly activeContext = signal<ActiveRunContext | null>(null);
  readonly postingQueue = signal<PostingQueueState | null>(null);
  readonly progressCompact = signal(false);

  readonly mockBoardId = signal('naukri-sandbox');
  readonly mockBoardMode = signal<'post' | 'capture'>('post');

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    void this.refreshAll();
    void this.recheckExtension();
    this.pollTimer = setInterval(() => {
      const ctx = this.activeContext();
      if (ctx && ctx.mode === 'chrome_extension') {
        void this.refreshRunsAndSyncActive();
      }
    }, 3000);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.bridge.stopSandboxCoordinator();
  }

  navBtnClass(tab: WorkspaceTab): string {
    return this.activeTab() === tab
      ? 'flex w-full items-center justify-between rounded-lg bg-indigo-50 px-3 py-2 text-indigo-700'
      : 'flex w-full items-center justify-between rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50';
  }

  selectedJob(): JobRequisition | undefined {
    const id = this.selectedJobId();
    return this.jobs().find((j) => j.id === id) ?? this.jobs()[0];
  }

  currentMockAdapter(): BoardAdapterConfig | undefined {
    return this.adapters().find((a) => a.boardId === this.mockBoardId());
  }

  async refreshAll(): Promise<void> {
    this.loading.set(true);
    try {
      const [jobs, adapters, sessions, runs, candidates, emailImports] = await Promise.all([
        this.atsApi.fetchJobs(),
        this.atsApi.fetchAdapters(),
        this.atsApi.fetchBoardSessions(),
        this.atsApi.fetchPostingRuns(),
        this.atsApi.fetchCandidates(),
        this.atsApi.fetchEmailImports(),
      ]);
      this.jobs.set(jobs);
      if (!this.selectedJobId() && jobs.length > 0) {
        this.selectedJobId.set(jobs[0].id);
      }
      this.adapters.set(adapters);
      this.sessions.set(sessions);
      this.runs.set(runs);
      this.candidates.set(candidates);
      this.emailImports.set(emailImports);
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

  async handleUpdateJob(event: { jobId: string; patch: Partial<JobRequisition> }): Promise<void> {
    const updated = await this.atsApi.updateJobFields(event.jobId, event.patch);
    this.jobs.set(this.jobs().map((j) => (j.id === updated.id ? updated : j)));
    this.toastMessage.set(`Updated ${updated.code} fields.`);
  }

  triggerJobEdit(): void {
    this.editTrigger.set(this.editTrigger() + 1);
  }

  async handleToggleSession(event: {
    boardId: string;
    isAuthenticated: boolean;
    accountLabel?: string;
  }): Promise<void> {
    const saved = await this.atsApi.updateBoardSession(event.boardId, {
      isAuthenticated: event.isAuthenticated,
      accountLabel: event.accountLabel,
      mode: this.connectionMode() === 'chrome_extension' ? 'extension' : 'sandbox',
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

    if (mode === 'chrome_extension') {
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
        this.toastMessage.set(ack.error || 'Extension did not acknowledge launch; switched to Sandbox view.');
        this.openBoardForRun(item.boardId);
        this.runSandboxFillerIfActive();
      }
      return;
    }

    this.openBoardForRun(item.boardId);
    setTimeout(() => this.runSandboxFillerIfActive(), 80);
  }

  runSandboxFillerIfActive(): void {
    const ctx = this.activeContext();
    if (!ctx || ctx.mode !== 'sandbox_bridge') return;
    void this.bridge.executeOnDocument(document, ctx, (updatedRun) => {
      this.activeContext.set({ ...ctx, run: updatedRun });
      this.runs.set(this.runs().map((r) => (r.runId === updatedRun.runId ? updatedRun : r)));
    });
  }

  resumeOrRefillActive(): void {
    const ctx = this.activeContext();
    if (!ctx) return;
    if (ctx.mode === 'sandbox_bridge') {
      this.openBoardForRun(ctx.run.boardId);
      setTimeout(() => this.runSandboxFillerIfActive(), 80);
    } else {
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
  }

  async confirmManualPublish(publishedUrl?: string): Promise<void> {
    const ctx = this.activeContext();
    if (!ctx) return;
    const updated = await this.bridge.syncStatus(ctx, 'published', {
      publishedUrl: publishedUrl || `/mock-board/${ctx.run.boardId}?publishedJobId=MANUAL-${Date.now()}`,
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

  openBoardForRun(boardId: string): void {
    this.mockBoardId.set(boardId);
    this.mockBoardMode.set('post');
    this.activeTab.set('mock_board');
  }

  openMockBoard(mode: 'post' | 'capture'): void {
    this.mockBoardMode.set(mode);
    this.activeTab.set('mock_board');
  }

  handleOpenPublishedUrl(url: string): void {
    if (url.startsWith('/mock-board/')) {
      this.activeTab.set('mock_board');
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  handleRetryJob(event: { jobId: string; boardId?: string }): void {
    this.selectedJobId.set(event.jobId);
    this.preselectedBoardId.set(event.boardId || null);
    this.activeTab.set('requisitions');
    this.postModalOpen.set(true);
  }

  onCandidateUpdated(updated: CandidateRecord): void {
    this.candidates.set(this.candidates().map((c) => (c.id === updated.id ? updated : c)));
  }

  onCandidateCaptured(event: { candidate: CandidateRecord; action: 'created' | 'updated' }): void {
    this.toastMessage.set(
      `${event.action === 'created' ? 'Captured' : 'Updated'} candidate ${event.candidate.fullName}.`
    );
    void this.refreshAll();
  }
}
