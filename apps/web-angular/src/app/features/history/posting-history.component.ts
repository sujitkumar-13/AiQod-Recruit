import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { PostingRun, PostingStatus } from '@yourats/shared';
import { StatusBadgeComponent } from '../../shared/components/status-badge.component';

@Component({
  selector: 'app-posting-history',
  standalone: true,
  imports: [CommonModule, FormsModule, StatusBadgeComponent],
  template: `
    <div class="space-y-5">
      <!-- Summary Strip -->
      <div class="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
        <button type="button" (click)="statusFilter.set('all')" class="p-4 text-left hover:bg-slate-50">
          <div class="text-xs font-medium text-slate-500">All Runs</div>
          <div class="mt-1 font-mono text-2xl font-bold text-slate-900">{{ runs.length }}</div>
        </button>
        <button type="button" (click)="statusFilter.set('published')" class="p-4 text-left hover:bg-slate-50">
          <div class="text-xs font-medium text-slate-500">Published</div>
          <div class="mt-1 font-mono text-2xl font-bold text-emerald-700">{{ countBy('published') }}</div>
        </button>
        <button type="button" (click)="statusFilter.set('ready_for_review')" class="p-4 text-left hover:bg-slate-50">
          <div class="text-xs font-medium text-slate-500">Needs Review</div>
          <div class="mt-1 font-mono text-2xl font-bold text-amber-700">{{ reviewCount() }}</div>
        </button>
        <button type="button" (click)="statusFilter.set('failed')" class="p-4 text-left hover:bg-slate-50">
          <div class="text-xs font-medium text-slate-500">Failed</div>
          <div class="mt-1 font-mono text-2xl font-bold text-red-700">{{ countBy('failed') }}</div>
        </button>
      </div>

      <!-- Filter Bar -->
      <div class="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center">
        <input
          type="text"
          [ngModel]="searchQuery()"
          (ngModelChange)="searchQuery.set($event)"
          placeholder="Search job title, board, or error..."
          class="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
        />
        <button
          type="button"
          (click)="refresh.emit()"
          class="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {{ loading ? 'Refreshing...' : 'Refresh History' }}
        </button>
      </div>

      <!-- Table -->
      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table class="min-w-full divide-y divide-slate-200 text-xs">
          <thead class="bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
            <tr>
              <th class="px-4 py-3">Job &amp; Board</th>
              <th class="px-4 py-3">Adapter</th>
              <th class="px-4 py-3">Status</th>
              <th class="px-4 py-3">Fields</th>
              <th class="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            @for (run of filteredRuns(); track run.runId) {
              <tr class="hover:bg-slate-50/70">
                <td class="px-4 py-3">
                  <div class="font-bold text-slate-900">{{ run.jobTitle }}</div>
                  <div class="text-slate-500">{{ run.boardName }}</div>
                  @if (run.errorMessage) {
                    <div class="mt-0.5 text-[11px] text-red-600">{{ run.errorMessage }}</div>
                  }
                </td>
                <td class="px-4 py-3 font-mono text-[11px] text-slate-600">v{{ run.adapterVersion }}</td>
                <td class="px-4 py-3">
                  <app-status-badge [status]="run.status" />
                </td>
                <td class="px-4 py-3 text-slate-600">
                  {{ run.filledFields.length }} filled · {{ run.unfilledFields.length }} manual
                </td>
                <td class="px-4 py-3 text-right">
                  @if (run.publishedUrl) {
                    <button
                      type="button"
                      (click)="openPublishedUrl.emit(run.publishedUrl)"
                      class="font-semibold text-indigo-600 hover:underline"
                    >
                      View Listing
                    </button>
                  } @else {
                    <button
                      type="button"
                      (click)="retryJob.emit({ jobId: run.jobId, boardId: run.boardId })"
                      class="rounded border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Retry
                    </button>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class PostingHistoryComponent {
  @Input() runs: PostingRun[] = [];
  @Input() loading = false;

  @Output() refresh = new EventEmitter<void>();
  @Output() openPublishedUrl = new EventEmitter<string>();
  @Output() retryJob = new EventEmitter<{ jobId: string; boardId?: string }>();

  readonly searchQuery = signal('');
  readonly statusFilter = signal<'all' | PostingStatus>('all');

  countBy(status: PostingStatus): number {
    return this.runs.filter((r) => r.status === status).length;
  }

  reviewCount(): number {
    return this.runs.filter(
      (r) => r.status === 'ready_for_review' || r.status === 'requires_manual_action'
    ).length;
  }

  filteredRuns(): PostingRun[] {
    const filter = this.statusFilter();
    const q = this.searchQuery().trim().toLowerCase();
    return this.runs.filter((run) => {
      const matchesStatus = filter === 'all' || run.status === filter;
      const matchesQ =
        !q ||
        run.jobTitle.toLowerCase().includes(q) ||
        run.boardName.toLowerCase().includes(q) ||
        (run.errorMessage ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesQ;
    });
  }
}
