import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    @if (open) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
        <div
          class="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
          role="dialog"
          aria-modal="true"
        >
          <h3 class="text-base font-bold text-slate-900">{{ title }}</h3>
          <p class="mt-2 text-sm text-slate-600">{{ description }}</p>
          <div class="mt-5 flex justify-end gap-2.5">
            <button
              type="button"
              (click)="cancelled.emit()"
              class="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {{ cancelLabel }}
            </button>
            <button
              type="button"
              (click)="confirmed.emit()"
              class="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              {{ confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  @Input() open = false;
  @Input() title = 'Confirm action';
  @Input() description = '';
  @Input() confirmLabel = 'Confirm';
  @Input() cancelLabel = 'Cancel';
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
}
