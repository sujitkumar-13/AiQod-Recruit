import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { UserPublic } from '@yourats/shared';
import { AtsApiService } from '../../core/services/ats-api.service';

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
      <div class="w-full max-w-md rounded-2xl border border-white/10 bg-white p-7 shadow-2xl">
        <div class="flex items-center gap-3">
          <svg width="34" height="34" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect width="28" height="28" rx="7" fill="#3B5BDB" />
            <path
              d="M14 6.5L20.5 19.5H17.3L16 16.7H12L10.7 19.5H7.5L14 6.5ZM14 10.6L12.8 14.1H15.2L14 10.6Z"
              fill="#FFFFFF"
            />
            <circle cx="20.5" cy="8.5" r="2" fill="#38BDF8" />
          </svg>
          <div>
            <h1 class="text-lg font-bold text-slate-900">AiQod Recruit ATS</h1>
            <p class="text-xs text-slate-500">Multi-tenant Recruiting &amp; Job Board Distribution</p>
          </div>
        </div>

        <div class="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            (click)="mode.set('login'); errorMsg.set(null)"
            [class]="
              mode() === 'login'
                ? 'rounded-lg bg-white py-2 text-slate-900 shadow-xs'
                : 'py-2 text-slate-500 hover:text-slate-800'
            "
          >
            Sign In
          </button>
          <button
            type="button"
            (click)="mode.set('register'); errorMsg.set(null)"
            [class]="
              mode() === 'register'
                ? 'rounded-lg bg-white py-2 text-slate-900 shadow-xs'
                : 'py-2 text-slate-500 hover:text-slate-800'
            "
          >
            Create Account
          </button>
        </div>

        <form (submit)="submit($event)" class="mt-5 space-y-3.5 text-xs">
          @if (mode() === 'register') {
            <div>
              <label class="block font-semibold text-slate-700">Full Name *</label>
              <input
                type="text"
                [(ngModel)]="fullName"
                name="fullName"
                required
                placeholder="e.g. Ananya Deshmukh"
                class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:border-[#3B5BDB] focus:outline-none"
              />
            </div>
            <div>
              <label class="block font-semibold text-slate-700">Company / Organization *</label>
              <input
                type="text"
                [(ngModel)]="companyName"
                name="companyName"
                required
                placeholder="e.g. Acme Technologies"
                class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:border-[#3B5BDB] focus:outline-none"
              />
            </div>
          }

          <div>
            <label class="block font-semibold text-slate-700">Work Email *</label>
            <input
              type="email"
              [(ngModel)]="email"
              name="email"
              required
              placeholder="recruiter@company.com"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:border-[#3B5BDB] focus:outline-none"
            />
          </div>

          <div>
            <label class="block font-semibold text-slate-700">Password *</label>
            <input
              type="password"
              [(ngModel)]="password"
              name="password"
              required
              minlength="8"
              placeholder="Minimum 8 characters"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 focus:border-[#3B5BDB] focus:outline-none"
            />
          </div>

          @if (errorMsg()) {
            <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700 font-medium">
              {{ errorMsg() }}
            </div>
          }

          <button
            type="submit"
            [disabled]="submitting()"
            class="w-full rounded-lg bg-[#3B5BDB] py-2.5 text-sm font-semibold text-white hover:bg-[#3451C6] disabled:opacity-60"
          >
            {{
              submitting()
                ? 'Please wait...'
                : mode() === 'login'
                  ? 'Sign In to Workspace'
                  : 'Create Workspace Account'
            }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class AuthComponent {
  private readonly atsApi = inject(AtsApiService);

  @Output() authenticated = new EventEmitter<UserPublic>();

  readonly mode = signal<'login' | 'register'>('login');
  readonly submitting = signal(false);
  readonly errorMsg = signal<string | null>(null);

  fullName = '';
  companyName = '';
  email = '';
  password = '';

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.submitting.set(true);
    this.errorMsg.set(null);
    try {
      if (this.mode() === 'register') {
        const res = await this.atsApi.register({
          email: this.email.trim(),
          password: this.password,
          fullName: this.fullName.trim(),
          companyName: this.companyName.trim(),
        });
        this.authenticated.emit(res.user);
      } else {
        const res = await this.atsApi.login({
          email: this.email.trim(),
          password: this.password,
        });
        this.authenticated.emit(res.user);
      }
    } catch (err) {
      this.errorMsg.set(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      this.submitting.set(false);
    }
  }
}
