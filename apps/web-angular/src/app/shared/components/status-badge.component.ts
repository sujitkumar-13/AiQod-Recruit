import { Component, Input } from '@angular/core';
import { POSTING_STATUS_META, type PostingStatus } from '@yourats/shared';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `
    <span [class]="badgeClasses()">
      <span [class]="dotClasses()"></span>
      {{ meta().label }}
    </span>
  `,
})
export class StatusBadgeComponent {
  @Input({ required: true }) status!: PostingStatus;

  meta() {
    return POSTING_STATUS_META[this.status] ?? POSTING_STATUS_META.not_started;
  }

  badgeClasses(): string {
    const tone = this.meta().tone;
    const toneStyles: Record<typeof tone, string> = {
      neutral: 'bg-slate-100 text-slate-700 border-slate-200',
      info: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      warning: 'bg-amber-50 text-amber-800 border-amber-200',
      success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      danger: 'bg-red-50 text-red-700 border-red-200',
    };
    return `inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${toneStyles[tone]}`;
  }

  dotClasses(): string {
    const tone = this.meta().tone;
    const dotStyles: Record<typeof tone, string> = {
      neutral: 'bg-slate-400',
      info: 'bg-indigo-600',
      warning: 'bg-amber-500',
      success: 'bg-emerald-600',
      danger: 'bg-red-600',
    };
    return `h-1.5 w-1.5 rounded-full ${dotStyles[tone]}`;
  }
}
