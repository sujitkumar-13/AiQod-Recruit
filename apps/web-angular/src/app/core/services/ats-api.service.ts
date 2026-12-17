import { Injectable } from '@angular/core';
import type {
  BoardAdapterConfig,
  BoardPayloadResponse,
  BoardSessionStatus,
  CandidateRecord,
  CandidateSourcePlatform,
  CandidateStage,
  DuplicateCheckResult,
  EmailImportLog,
  FillTelemetryEvent,
  JobRequisition,
  PostingRun,
  PostingStatus,
  ResumeUploadPayload,
  UnfilledFieldReport,
} from '@yourats/shared';

export class DuplicateRunError extends Error {
  readonly existingRun?: PostingRun;

  constructor(message: string, existingRun?: PostingRun) {
    super(message);
    this.name = 'DuplicateRunError';
    this.existingRun = existingRun;
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      existingRun?: PostingRun;
    };
    if (res.status === 409 && body.existingRun) {
      throw new DuplicateRunError(
        body.error || 'An active posting run is already in progress.',
        body.existingRun
      );
    }
    throw new Error(body.error || `Request failed with status ${res.status}.`);
  }
  return res.json() as Promise<T>;
}

export async function fetchAdapterApi(boardId: string): Promise<BoardAdapterConfig> {
  const data = await parseJson<{ adapter: BoardAdapterConfig }>(
    await fetch(`/api/adapters/${encodeURIComponent(boardId)}`)
  );
  return data.adapter;
}

export async function fetchBoardPayloadPreviewApi(
  jobId: string,
  boardId: string
): Promise<BoardPayloadResponse> {
  return parseJson<BoardPayloadResponse>(
    await fetch(
      `/api/jobs/${encodeURIComponent(jobId)}/board-payload?board=${encodeURIComponent(boardId)}`
    )
  );
}

export async function issueExtensionSessionToken(params: {
  jobId: string;
  boardId: string;
  allowDuplicate?: boolean;
}): Promise<{ token: string; expiresAt: string; run: PostingRun }> {
  return parseJson<{ token: string; expiresAt: string; run: PostingRun }>(
    await fetch('/api/auth/extension-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    })
  );
}

export async function updatePostingRunStatusApi(params: {
  jobId: string;
  boardId: string;
  runId: string;
  token: string;
  status: PostingStatus;
  adapterVersion?: string;
  filledFields?: string[];
  unfilledFields?: UnfilledFieldReport[];
  publishedUrl?: string | null;
  errorMessage?: string | null;
}): Promise<PostingRun> {
  const data = await parseJson<{ run: PostingRun }>(
    await fetch(`/api/jobs/${encodeURIComponent(params.jobId)}/board-status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        runId: params.runId,
        boardId: params.boardId,
        status: params.status,
        adapterVersion: params.adapterVersion,
        filledFields: params.filledFields,
        unfilledFields: params.unfilledFields,
        publishedUrl: params.publishedUrl,
        errorMessage: params.errorMessage,
      }),
    })
  );
  return data.run;
}

export async function recordFillTelemetryApi(params: {
  token: string;
  runId: string;
  boardId: string;
  adapterVersion: string;
  totalFields: number;
  filledCount: number;
  failedFields: Array<{ boardFieldId: string; reason: string }>;
  durationMs: number;
}): Promise<FillTelemetryEvent> {
  const data = await parseJson<{ event: FillTelemetryEvent }>(
    await fetch('/api/telemetry/fill-run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        runId: params.runId,
        boardId: params.boardId,
        adapterVersion: params.adapterVersion,
        totalFields: params.totalFields,
        filledCount: params.filledCount,
        failedFields: params.failedFields,
        durationMs: params.durationMs,
      }),
    })
  );
  return data.event;
}

@Injectable({ providedIn: 'root' })
export class AtsApiService {
  async fetchJobs(): Promise<JobRequisition[]> {
    const data = await parseJson<{ jobs: JobRequisition[] }>(await fetch('/api/jobs'));
    return data.jobs;
  }

  async updateJobFields(
    jobId: string,
    patch: Partial<JobRequisition>
  ): Promise<JobRequisition> {
    const data = await parseJson<{ job: JobRequisition }>(
      await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
    );
    return data.job;
  }

  async fetchAdapters(): Promise<BoardAdapterConfig[]> {
    const data = await parseJson<{ adapters: BoardAdapterConfig[] }>(await fetch('/api/adapters'));
    return data.adapters;
  }

  async fetchAdapter(boardId: string): Promise<BoardAdapterConfig> {
    return fetchAdapterApi(boardId);
  }

  async fetchBoardSessions(): Promise<Record<string, BoardSessionStatus>> {
    const data = await parseJson<{ sessions: Record<string, BoardSessionStatus> }>(
      await fetch('/api/board-sessions')
    );
    return data.sessions;
  }

  async updateBoardSession(
    boardId: string,
    payload: { isAuthenticated: boolean; accountLabel?: string; mode?: 'sandbox' | 'extension' }
  ): Promise<BoardSessionStatus> {
    const data = await parseJson<{ session: BoardSessionStatus }>(
      await fetch(`/api/board-sessions/${encodeURIComponent(boardId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    );
    return data.session;
  }

  async fetchBoardPayloadPreview(jobId: string, boardId: string): Promise<BoardPayloadResponse> {
    return fetchBoardPayloadPreviewApi(jobId, boardId);
  }

  async issueExtensionSessionToken(params: {
    jobId: string;
    boardId: string;
    allowDuplicate?: boolean;
  }): Promise<{ token: string; expiresAt: string; run: PostingRun }> {
    return issueExtensionSessionToken(params);
  }

  async fetchPostingRuns(filters?: {
    jobId?: string;
    boardId?: string;
    status?: string;
    q?: string;
  }): Promise<PostingRun[]> {
    const query = new URLSearchParams();
    if (filters?.jobId) query.set('jobId', filters.jobId);
    if (filters?.boardId) query.set('boardId', filters.boardId);
    if (filters?.status) query.set('status', filters.status);
    if (filters?.q) query.set('q', filters.q);
    const qs = query.toString();
    const data = await parseJson<{ runs: PostingRun[] }>(
      await fetch(`/api/posting-runs${qs ? `?${qs}` : ''}`)
    );
    return data.runs;
  }

  async updatePostingRunStatus(params: {
    jobId: string;
    boardId: string;
    runId: string;
    token: string;
    status: PostingStatus;
    adapterVersion?: string;
    filledFields?: string[];
    unfilledFields?: UnfilledFieldReport[];
    publishedUrl?: string | null;
    errorMessage?: string | null;
  }): Promise<PostingRun> {
    const data = await parseJson<{ run: PostingRun }>(
      await fetch(`/api/jobs/${encodeURIComponent(params.jobId)}/board-status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.token}`,
        },
        body: JSON.stringify({
          runId: params.runId,
          boardId: params.boardId,
          status: params.status,
          adapterVersion: params.adapterVersion,
          filledFields: params.filledFields,
          unfilledFields: params.unfilledFields,
          publishedUrl: params.publishedUrl,
          errorMessage: params.errorMessage,
        }),
      })
    );
    return data.run;
  }

  async recordFillTelemetry(params: {
    token: string;
    runId: string;
    boardId: string;
    adapterVersion: string;
    totalFields: number;
    filledCount: number;
    failedFields: Array<{ boardFieldId: string; reason: string }>;
    durationMs: number;
  }): Promise<FillTelemetryEvent> {
    const data = await parseJson<{ event: FillTelemetryEvent }>(
      await fetch('/api/telemetry/fill-run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.token}`,
        },
        body: JSON.stringify({
          runId: params.runId,
          boardId: params.boardId,
          adapterVersion: params.adapterVersion,
          totalFields: params.totalFields,
          filledCount: params.filledCount,
          failedFields: params.failedFields,
          durationMs: params.durationMs,
        }),
      })
    );
    return data.event;
  }

  async fetchTelemetry(): Promise<FillTelemetryEvent[]> {
    const data = await parseJson<{ events: FillTelemetryEvent[] }>(
      await fetch('/api/telemetry/fill-run')
    );
    return data.events;
  }

  async issueCaptureSessionToken(recruiterEmail?: string): Promise<{
    token: string;
    expiresAt: string;
    purpose: string;
  }> {
    return parseJson<{ token: string; expiresAt: string; purpose: string }>(
      await fetch('/api/auth/capture-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recruiterEmail }),
      })
    );
  }

  async fetchCandidates(filters?: {
    jobId?: string;
    stage?: string;
    source?: string;
    q?: string;
  }): Promise<CandidateRecord[]> {
    const query = new URLSearchParams();
    if (filters?.jobId && filters.jobId !== 'all') query.set('jobId', filters.jobId);
    if (filters?.stage && filters.stage !== 'all') query.set('stage', filters.stage);
    if (filters?.source && filters.source !== 'all') query.set('source', filters.source);
    if (filters?.q) query.set('q', filters.q);
    const qs = query.toString();
    const data = await parseJson<{ candidates: CandidateRecord[] }>(
      await fetch(`/api/candidates${qs ? `?${qs}` : ''}`)
    );
    return data.candidates;
  }

  async checkCandidateDuplicate(payload: {
    fullName?: string;
    email?: string;
    phone?: string;
    profileUrl?: string;
  }): Promise<DuplicateCheckResult> {
    return parseJson<DuplicateCheckResult>(
      await fetch('/api/candidates/check-duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    );
  }

  async captureCandidate(params: {
    token: string;
    fullName: string;
    email?: string | null;
    phone?: string | null;
    profileUrl?: string | null;
    currentTitle?: string | null;
    experienceSummary?: string | null;
    skills: string[];
    sourcePlatform: CandidateSourcePlatform;
    jobId: string;
    stage: CandidateStage;
    resume?: ResumeUploadPayload | null;
    resolution?: 'auto' | 'merge' | 'create_new';
    targetCandidateId?: string;
  }): Promise<{
    action: 'created' | 'updated';
    candidate: CandidateRecord;
    duplicate: DuplicateCheckResult;
  }> {
    const res = await fetch('/api/candidates/capture', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        fullName: params.fullName,
        email: params.email ?? null,
        phone: params.phone ?? null,
        profileUrl: params.profileUrl ?? null,
        currentTitle: params.currentTitle ?? null,
        experienceSummary: params.experienceSummary ?? null,
        skills: params.skills,
        sourcePlatform: params.sourcePlatform,
        jobId: params.jobId,
        stage: params.stage,
        resume: params.resume ?? null,
        resolution: params.resolution ?? 'auto',
        targetCandidateId: params.targetCandidateId,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      action?: 'created' | 'updated';
      candidate?: CandidateRecord;
      duplicate?: DuplicateCheckResult;
      resolutionRequired?: boolean;
    };

    if (!res.ok) {
      const err = new Error(data.error || `Capture failed with status ${res.status}.`) as Error & {
        status?: number;
        duplicate?: DuplicateCheckResult;
      };
      err.status = res.status;
      err.duplicate = data.duplicate;
      throw err;
    }

    return {
      action: data.action!,
      candidate: data.candidate!,
      duplicate: data.duplicate!,
    };
  }

  async updateCandidateStage(params: {
    candidateId: string;
    jobId: string;
    stage: CandidateStage;
  }): Promise<CandidateRecord> {
    const data = await parseJson<{ candidate: CandidateRecord }>(
      await fetch(`/api/candidates/${encodeURIComponent(params.candidateId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: params.jobId, stage: params.stage }),
      })
    );
    return data.candidate;
  }

  async fetchEmailImports(): Promise<EmailImportLog[]> {
    const data = await parseJson<{ logs: EmailImportLog[] }>(
      await fetch('/api/candidates/email-imports')
    );
    return data.logs;
  }

  async importCandidateEmail(params: {
    rawEmail?: string;
    from?: string;
    subject?: string;
    textBody?: string;
    jobId?: string;
    stage?: CandidateStage;
    resolution?: 'auto' | 'merge' | 'create_new';
    attachment?: ResumeUploadPayload | null;
  }): Promise<{
    action: 'created' | 'updated';
    candidate: CandidateRecord;
    log: EmailImportLog;
  }> {
    const res = await fetch('/api/candidates/import-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      action?: 'created' | 'updated';
      candidate?: CandidateRecord;
      log?: EmailImportLog;
      duplicate?: DuplicateCheckResult;
    };

    if (!res.ok) {
      const err = new Error(data.error || `Email import failed (${res.status}).`) as Error & {
        status?: number;
        duplicate?: DuplicateCheckResult;
      };
      err.status = res.status;
      err.duplicate = data.duplicate;
      throw err;
    }

    return {
      action: data.action!,
      candidate: data.candidate!,
      log: data.log!,
    };
  }
}
