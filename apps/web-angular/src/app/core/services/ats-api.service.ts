import { Injectable } from '@angular/core';
import type {
  AuthSessionResponse,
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
  UserPublic,
} from '@yourats/shared';

const USER_TOKEN_KEY = 'aiqod_user_token';

export class DuplicateRunError extends Error {
  readonly existingRun?: PostingRun;

  constructor(message: string, existingRun?: PostingRun) {
    super(message);
    this.name = 'DuplicateRunError';
    this.existingRun = existingRun;
  }
}

export function getStoredUserToken(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(USER_TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

export function setStoredUserToken(token: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (token) {
      localStorage.setItem(USER_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(USER_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getStoredUserToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra ?? {}),
  };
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
      `/api/jobs/${encodeURIComponent(jobId)}/board-payload?board=${encodeURIComponent(boardId)}`,
      { headers: authHeaders() }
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
      headers: authHeaders({ 'Content-Type': 'application/json' }),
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
  async register(params: {
    email: string;
    password: string;
    fullName: string;
    companyName: string;
  }): Promise<AuthSessionResponse> {
    const res = await parseJson<AuthSessionResponse>(
      await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      })
    );
    setStoredUserToken(res.token);
    return res;
  }

  async login(params: { email: string; password: string }): Promise<AuthSessionResponse> {
    const res = await parseJson<AuthSessionResponse>(
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      })
    );
    setStoredUserToken(res.token);
    return res;
  }

  async fetchMe(): Promise<UserPublic> {
    const data = await parseJson<{ user: UserPublic }>(
      await fetch('/api/auth/me', { headers: authHeaders() })
    );
    return data.user;
  }

  logout(): void {
    setStoredUserToken(null);
  }

  async fetchJobs(): Promise<JobRequisition[]> {
    const data = await parseJson<{ jobs: JobRequisition[] }>(
      await fetch('/api/jobs', { headers: authHeaders() })
    );
    return data.jobs;
  }

  async createJob(payload: Partial<JobRequisition>): Promise<JobRequisition> {
    const data = await parseJson<{ job: JobRequisition }>(
      await fetch('/api/jobs', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      })
    );
    return data.job;
  }

  async updateJobFields(
    jobId: string,
    patch: Partial<JobRequisition>
  ): Promise<JobRequisition> {
    const data = await parseJson<{ job: JobRequisition }>(
      await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch),
      })
    );
    return data.job;
  }

  async deleteJob(jobId: string): Promise<void> {
    await parseJson<{ ok: boolean }>(
      await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      })
    );
  }

  async fetchAdapters(): Promise<BoardAdapterConfig[]> {
    const data = await parseJson<{ adapters: BoardAdapterConfig[] }>(await fetch('/api/adapters'));
    return data.adapters;
  }

  async updateAdapter(
    boardId: string,
    patch: Partial<BoardAdapterConfig>
  ): Promise<BoardAdapterConfig> {
    const data = await parseJson<{ adapter: BoardAdapterConfig }>(
      await fetch(`/api/adapters/${encodeURIComponent(boardId)}`, {
        method: 'PUT',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch),
      })
    );
    return data.adapter;
  }

  async fetchTelemetryAlerts(): Promise<
    Array<{
      boardId: string;
      adapterVersion: string;
      runs: number;
      failureRate: number;
      needsAttention: boolean;
    }>
  > {
    const data = await parseJson<{
      alerts: Array<{
        boardId: string;
        adapterVersion: string;
        runs: number;
        failureRate: number;
        needsAttention: boolean;
      }>;
    }>(await fetch('/api/telemetry/alerts', { headers: authHeaders() }));
    return data.alerts;
  }

  async fetchAdapter(boardId: string): Promise<BoardAdapterConfig> {
    return fetchAdapterApi(boardId);
  }

  async fetchBoardSessions(): Promise<Record<string, BoardSessionStatus>> {
    const data = await parseJson<{ sessions: Record<string, BoardSessionStatus> }>(
      await fetch('/api/board-sessions', { headers: authHeaders() })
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
        headers: authHeaders({ 'Content-Type': 'application/json' }),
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
      await fetch(`/api/posting-runs${qs ? `?${qs}` : ''}`, { headers: authHeaders() })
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
    return updatePostingRunStatusApi(params);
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
    return recordFillTelemetryApi(params);
  }

  async fetchTelemetry(): Promise<FillTelemetryEvent[]> {
    const data = await parseJson<{ events: FillTelemetryEvent[] }>(
      await fetch('/api/telemetry/fill-run', { headers: authHeaders() })
    );
    return data.events;
  }

  async issueCaptureSessionToken(): Promise<{
    token: string;
    expiresAt: string;
    purpose: string;
  }> {
    return parseJson<{ token: string; expiresAt: string; purpose: string }>(
      await fetch('/api/auth/capture-token', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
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
      await fetch(`/api/candidates${qs ? `?${qs}` : ''}`, { headers: authHeaders() })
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
        headers: authHeaders({ 'Content-Type': 'application/json' }),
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
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ jobId: params.jobId, stage: params.stage }),
      })
    );
    return data.candidate;
  }

  async downloadResume(candidateId: string, fileName: string): Promise<void> {
    const res = await fetch(`/api/candidates/${encodeURIComponent(candidateId)}/resume`, {
      headers: authHeaders(),
    });
    if (!res.ok) {
      throw new Error('Unable to download candidate resume.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async fetchEmailImports(): Promise<EmailImportLog[]> {
    const data = await parseJson<{ logs: EmailImportLog[] }>(
      await fetch('/api/candidates/email-imports', { headers: authHeaders() })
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
      headers: authHeaders({ 'Content-Type': 'application/json' }),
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
