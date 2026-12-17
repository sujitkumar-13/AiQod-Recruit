import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type {
  EmploymentType,
  JobRequisition,
  WorkMode,
} from '@yourats/shared';

@Component({
  selector: 'app-job-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (isOpen) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
        <div
          class="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 class="text-base font-bold text-slate-900">
                {{ editingJob ? 'Edit Job Requisition' : 'Create Job Requisition' }}
              </h2>
              <p class="text-xs text-slate-500">
                Fields map automatically to external job boards when posting via Chrome Extension.
              </p>
            </div>
            <button
              type="button"
              (click)="closeModal.emit()"
              class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <form (submit)="submit($event)" class="flex-1 overflow-y-auto px-6 py-5 space-y-4 text-xs">
            <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700">Job Title *</label>
                <input
                  type="text"
                  [(ngModel)]="title"
                  name="title"
                  required
                  placeholder="e.g. Senior Backend Engineer"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Company Name *</label>
                <input
                  type="text"
                  [(ngModel)]="companyName"
                  name="companyName"
                  required
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Department *</label>
                <input
                  type="text"
                  [(ngModel)]="department"
                  name="department"
                  required
                  placeholder="e.g. Engineering"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Location *</label>
                <input
                  type="text"
                  [(ngModel)]="location"
                  name="location"
                  placeholder="e.g. Bengaluru, Karnataka"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Employment Type</label>
                <select
                  [(ngModel)]="employmentType"
                  name="employmentType"
                  class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="Full-time">Full-time</option>
                  <option value="Part-time">Part-time</option>
                  <option value="Contract">Contract</option>
                  <option value="Internship">Internship</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Work Mode</label>
                <select
                  [(ngModel)]="workMode"
                  name="workMode"
                  class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="Hybrid">Hybrid</option>
                  <option value="Onsite">Onsite</option>
                  <option value="Remote">Remote</option>
                </select>
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Salary Min (INR / Year)</label>
                <input
                  type="number"
                  [(ngModel)]="salaryMin"
                  name="salaryMin"
                  placeholder="e.g. 1800000"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Salary Max (INR / Year)</label>
                <input
                  type="number"
                  [(ngModel)]="salaryMax"
                  name="salaryMax"
                  placeholder="e.g. 3000000"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Min Experience (Years)</label>
                <input
                  type="number"
                  [(ngModel)]="expMin"
                  name="expMin"
                  min="0"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Max Experience (Years)</label>
                <input
                  type="number"
                  [(ngModel)]="expMax"
                  name="expMax"
                  min="0"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700">Key Skills (comma separated) *</label>
                <input
                  type="text"
                  [(ngModel)]="skillsText"
                  name="skillsText"
                  placeholder="Python, Angular, MongoDB, FastAPI"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Requisition Status</label>
                <select
                  [(ngModel)]="status"
                  name="status"
                  class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="Open">Open</option>
                  <option value="Draft">Draft</option>
                  <option value="Paused">Paused</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
            </div>

            <div>
              <label class="block font-semibold text-slate-700">Job Description *</label>
              <textarea
                [(ngModel)]="description"
                name="description"
                rows="4"
                required
                placeholder="Describe the role, responsibilities, and team..."
                class="mt-1 w-full rounded-lg border border-slate-300 p-2.5"
              ></textarea>
            </div>

            <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700">Responsibilities (one per line)</label>
                <textarea
                  [(ngModel)]="responsibilitiesText"
                  name="responsibilitiesText"
                  rows="3"
                  class="mt-1 w-full rounded-lg border border-slate-300 p-2.5"
                ></textarea>
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Qualifications (one per line)</label>
                <textarea
                  [(ngModel)]="qualificationsText"
                  name="qualificationsText"
                  rows="3"
                  class="mt-1 w-full rounded-lg border border-slate-300 p-2.5"
                ></textarea>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label class="block font-semibold text-slate-700">ATS Apply Base URL (optional)</label>
                <input
                  type="url"
                  [(ngModel)]="applicationBaseUrl"
                  name="applicationBaseUrl"
                  placeholder="https://careers.yourcompany.com/jobs/..."
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label class="block font-semibold text-slate-700">Perks &amp; Benefits (comma separated)</label>
                <input
                  type="text"
                  [(ngModel)]="benefitsText"
                  name="benefitsText"
                  placeholder="Health Cover, Remote Stipend"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <!-- Board-Specific Fields (Section 3.9 of Approach B) -->
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div class="font-bold text-slate-800">Board-Specific Mapping Fields (Optional)</div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="block font-semibold text-slate-600">Naukri Industry</label>
                  <input
                    type="text"
                    [(ngModel)]="naukriIndustry"
                    name="naukriIndustry"
                    placeholder="e.g. IT Services & Consulting"
                    class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-600">Naukri Functional Area</label>
                  <input
                    type="text"
                    [(ngModel)]="naukriFunctionalArea"
                    name="naukriFunctionalArea"
                    placeholder="e.g. Engineering - Software & QA"
                    class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-600">Internshala Stipend / Duration</label>
                  <input
                    type="text"
                    [(ngModel)]="internshalaStipend"
                    name="internshalaStipend"
                    placeholder="e.g. ₹25,000/month · 6 months"
                    class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-600">Unstop Eligibility</label>
                  <input
                    type="text"
                    [(ngModel)]="unstopEligibility"
                    name="unstopEligibility"
                    placeholder="e.g. B.Tech / Graduates 2024-2026"
                    class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                  />
                </div>
              </div>
            </div>

            @if (errorMsg()) {
              <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700 font-medium">
                {{ errorMsg() }}
              </div>
            }

            <div class="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                (click)="closeModal.emit()"
                class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="rounded-lg bg-[#3B5BDB] px-5 py-2 text-xs font-semibold text-white hover:bg-[#3451C6]"
              >
                {{ editingJob ? 'Save Changes' : 'Create Job Requisition' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
})
export class JobFormModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() editingJob: JobRequisition | null = null;
  @Input() defaultCompanyName = '';

  @Output() closeModal = new EventEmitter<void>();
  @Output() saveJob = new EventEmitter<Partial<JobRequisition>>();

  readonly errorMsg = signal<string | null>(null);

  title = '';
  companyName = '';
  department = 'Engineering';
  location = '';
  employmentType: EmploymentType = 'Full-time';
  workMode: WorkMode = 'Hybrid';
  salaryMin: number | null = null;
  salaryMax: number | null = null;
  expMin = 2;
  expMax = 5;
  skillsText = '';
  status: JobRequisition['status'] = 'Open';
  description = '';
  responsibilitiesText = '';
  qualificationsText = '';
  benefitsText = '';
  applicationBaseUrl = '';
  naukriIndustry = '';
  naukriFunctionalArea = '';
  internshalaStipend = '';
  unstopEligibility = '';

  ngOnChanges(): void {
    if (!this.isOpen) return;
    this.errorMsg.set(null);
    const job = this.editingJob;
    if (job) {
      this.title = job.title;
      this.companyName = job.companyName;
      this.department = job.department;
      this.location = job.location;
      this.employmentType = job.employmentType;
      this.workMode = job.workMode;
      this.salaryMin = job.salaryRange?.min ?? null;
      this.salaryMax = job.salaryRange?.max ?? null;
      this.expMin = job.experienceRange.minYears;
      this.expMax = job.experienceRange.maxYears;
      this.skillsText = job.skills.join(', ');
      this.status = job.status;
      this.description = job.description;
      this.responsibilitiesText = job.responsibilities.join('\n');
      this.qualificationsText = job.qualifications.join('\n');
      this.benefitsText = job.benefits.join(', ');
      this.applicationBaseUrl = job.applicationBaseUrl;
      this.naukriIndustry = job.boardDetails?.['naukriIndustry'] ?? '';
      this.naukriFunctionalArea = job.boardDetails?.['naukriFunctionalArea'] ?? '';
      this.internshalaStipend = job.boardDetails?.['internshalaStipend'] ?? '';
      this.unstopEligibility = job.boardDetails?.['unstopEligibility'] ?? '';
    } else {
      this.title = '';
      this.companyName = this.defaultCompanyName;
      this.department = 'Engineering';
      this.location = '';
      this.employmentType = 'Full-time';
      this.workMode = 'Hybrid';
      this.salaryMin = null;
      this.salaryMax = null;
      this.expMin = 2;
      this.expMax = 5;
      this.skillsText = '';
      this.status = 'Open';
      this.description = '';
      this.responsibilitiesText = '';
      this.qualificationsText = '';
      this.benefitsText = '';
      this.applicationBaseUrl = '';
      this.naukriIndustry = '';
      this.naukriFunctionalArea = '';
      this.internshalaStipend = '';
      this.unstopEligibility = '';
    }
  }

  submit(event: Event): void {
    event.preventDefault();
    this.errorMsg.set(null);

    if (this.title.trim().length < 2) {
      this.errorMsg.set('Job title is required.');
      return;
    }
    if (this.description.trim().length < 10) {
      this.errorMsg.set('Job description must be at least 10 characters.');
      return;
    }

    let salaryRange: JobRequisition['salaryRange'] = null;
    if (this.salaryMin !== null && this.salaryMax !== null && (this.salaryMin > 0 || this.salaryMax > 0)) {
      if (this.salaryMin <= 0 || this.salaryMax < this.salaryMin) {
        this.errorMsg.set('Salary Max must be greater than or equal to Salary Min.');
        return;
      }
      salaryRange = {
        min: Number(this.salaryMin),
        max: Number(this.salaryMax),
        currency: 'INR',
        period: 'Annual',
      };
    }

    const boardDetails: Record<string, string> = {};
    if (this.naukriIndustry.trim()) boardDetails['naukriIndustry'] = this.naukriIndustry.trim();
    if (this.naukriFunctionalArea.trim()) boardDetails['naukriFunctionalArea'] = this.naukriFunctionalArea.trim();
    if (this.internshalaStipend.trim()) boardDetails['internshalaStipend'] = this.internshalaStipend.trim();
    if (this.unstopEligibility.trim()) boardDetails['unstopEligibility'] = this.unstopEligibility.trim();

    this.saveJob.emit({
      title: this.title.trim(),
      companyName: this.companyName.trim(),
      department: this.department.trim(),
      location: this.location.trim(),
      employmentType: this.employmentType,
      workMode: this.workMode,
      salaryRange,
      experienceRange: {
        minYears: Number(this.expMin) || 0,
        maxYears: Math.max(Number(this.expMin) || 0, Number(this.expMax) || 0),
      },
      skills: this.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
      responsibilities: this.responsibilitiesText.split('\n').map((s) => s.trim()).filter(Boolean),
      qualifications: this.qualificationsText.split('\n').map((s) => s.trim()).filter(Boolean),
      benefits: this.benefitsText.split(',').map((s) => s.trim()).filter(Boolean),
      status: this.status,
      description: this.description.trim(),
      ...(this.applicationBaseUrl.trim() ? { applicationBaseUrl: this.applicationBaseUrl.trim() } : {}),
      boardDetails,
    });
  }
}
