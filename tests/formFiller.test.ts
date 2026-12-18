// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  detectLoginState,
  detectPublishSuccess,
  fillFormWithAdapter,
  getBoardAdapter,
  isProtectedSubmitControl,
  waitForFormReady,
} from '@yourats/shared';

describe('Form Filler Engine, Login Detection & Publish Guardrails', () => {
  const adapter = getBoardAdapter('naukri-sandbox')!;

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('detects unauthenticated login screen vs authenticated posting form', () => {
    document.body.innerHTML = `<div data-board-login-form="true"><input id="naukri-login-email" /></div>`;
    expect(detectLoginState(document, 'http://localhost:3000/mock-board/naukri', adapter)).toBe(
      'unauthenticated'
    );

    document.body.innerHTML = `<form id="naukri-post-job-form" data-board-authenticated="true"></form>`;
    expect(detectLoginState(document, 'http://localhost:3000/mock-board/naukri', adapter)).toBe(
      'authenticated'
    );
  });

  it('waits via MutationObserver until dynamically rendered fields appear', async () => {
    document.body.innerHTML = `<form id="naukri-post-job-form"><input id="nb-job-title" /></form>`;

    setTimeout(() => {
      const form = document.getElementById('naukri-post-job-form')!;
      const skills = document.createElement('input');
      skills.id = 'nb-skills-input';
      const resp = document.createElement('textarea');
      resp.id = 'nb-responsibilities';
      form.appendChild(skills);
      form.appendChild(resp);
    }, 30);

    const ready = await waitForFormReady(document, adapter, 1000);
    expect(ready).toBe(true);
  });

  it('fills inputs, selects, typeahead suggestions, and rich text without clicking Publish', async () => {
    document.body.innerHTML = `
      <form id="naukri-post-job-form" data-board-authenticated="true">
        <input id="nb-job-title" type="text" />
        <input id="nb-company-name" type="text" />
        <select id="nb-employment-type"><option value=""></option><option value="full_time">Full-time</option></select>
        <select id="nb-work-mode"><option value=""></option><option value="hybrid">Hybrid</option></select>
        <input id="nb-location-typeahead" type="text" />
        <ul id="suggestions"></ul>
        <select id="nb-experience-band"><option value=""></option><option value="5-8">5-8</option></select>
        <input id="nb-salary-range" type="text" />
        <input id="nb-skills-input" type="text" />
        <div id="nb-description-editor" contenteditable="true"></div>
        <textarea id="nb-responsibilities"></textarea>
        <textarea id="nb-qualifications"></textarea>
        <textarea id="nb-benefits"></textarea>
        <input id="nb-application-url" type="text" />
        <input id="nb-recruiter-email" type="text" />
        <button id="nb-publish-btn" type="button" data-action="publish">Publish Job</button>
      </form>
    `;

    const publishBtn = document.getElementById('nb-publish-btn')!;
    const publishClickSpy = vi.fn();
    publishBtn.addEventListener('click', publishClickSpy);
    expect(isProtectedSubmitControl(publishBtn)).toBe(true);

    const locationInput = document.getElementById('nb-location-typeahead') as HTMLInputElement;
    locationInput.addEventListener('input', () => {
      const list = document.getElementById('suggestions')!;
      list.innerHTML = `<li role="option" data-location-option="Bengaluru, Karnataka">Bengaluru, Karnataka</li>`;
      list.firstElementChild?.addEventListener('click', () => {
        locationInput.value = 'Bengaluru, Karnataka';
        locationInput.setAttribute('data-selected', 'true');
      });
    });

    const result = await fillFormWithAdapter(document, adapter, {
      jobTitle: 'Senior Engineer',
      companyName: 'Aetheris',
      employmentType: 'full_time',
      workMode: 'hybrid',
      location: 'Bengaluru, Karnataka',
      experienceRange: '5-8',
      salaryRange: 'INR 30,00,000 – 40,00,000 / Annual',
      skills: 'TypeScript, Node.js',
      jobDescription: '<p>Build resilient ATS integrations.</p>',
      responsibilities: '• Ship reliable APIs',
      qualifications: '• B.Tech CS',
      benefits: 'Health Cover',
      applicationUrl: 'https://careers.aetheris.example.com/jobs/1?src=naukri-sandbox',
      recruiterEmail: 'ananya@aetheris.example.com',
    });

    expect(result.filledFields).toHaveLength(14);
    expect(result.unfilledFields).toHaveLength(0);
    expect(publishClickSpy).not.toHaveBeenCalled();
    expect((document.getElementById('nb-job-title') as HTMLInputElement).value).toBe('Senior Engineer');
    expect(document.getElementById('nb-job-title')?.getAttribute('data-ats-filled')).toBe('true');
    expect(locationInput.getAttribute('data-selected')).toBe('true');
    expect(document.getElementById('nb-description-editor')?.textContent).toContain(
      'Build resilient ATS integrations.'
    );
  });

  it('reports unfilled fields cleanly when a required selector or typeahead match is missing', async () => {
    document.body.innerHTML = `
      <form id="naukri-post-job-form" data-board-authenticated="true">
        <input id="nb-job-title" type="text" />
      </form>
    `;

    const result = await fillFormWithAdapter(document, adapter, {
      jobTitle: 'Senior Engineer',
      companyName: 'Aetheris',
    });

    expect(result.filledFields).toContain('jobTitle');
    expect(result.requiresManualAction).toBe(true);
    expect(result.unfilledFields.some((f) => f.boardFieldId === 'companyName')).toBe(true);
  });

  it('extracts published URL only after manual confirmation screen renders', () => {
    expect(detectPublishSuccess(document, adapter).published).toBe(false);

    document.body.innerHTML = `
      <div data-board-published="true">
        <div data-published-job-url="/mock-board/naukri?publishedJobId=NAUKRI-999111"></div>
      </div>
    `;

    const status = detectPublishSuccess(document, adapter);
    expect(status.published).toBe(true);
    expect(status.ambiguous).toBe(false);
    expect(status.publishedUrl).toBe('/mock-board/naukri?publishedJobId=NAUKRI-999111');
  });

  it('flags ambiguous publish confirmation when verified URL is missing or unsafe, and sanitizes rich text', async () => {
    document.body.innerHTML = `
      <form id="naukri-post-job-form" data-board-authenticated="true">
        <div id="nb-description-editor" contenteditable="true"></div>
      </form>
    `;

    await fillFormWithAdapter(document, adapter, {
      jobDescription: '<p>Clean copy</p><img src="x" onerror="window.__xss=true" /><script>window.__xss=true</script>',
    });

    const editor = document.getElementById('nb-description-editor')!;
    expect(editor.querySelector('script')).toBeNull();
    expect(editor.querySelector('img')).toBeNull();
    expect(editor.textContent).toContain('Clean copy');

    document.body.innerHTML = `<div data-board-published="true"></div>`;
    const missingUrl = detectPublishSuccess(document, adapter);
    expect(missingUrl.published).toBe(false);
    expect(missingUrl.ambiguous).toBe(true);

    document.body.innerHTML = `
      <div data-board-published="true">
        <div data-published-job-url="javascript:alert(1)"></div>
      </div>
    `;
    const unsafeUrl = detectPublishSuccess(document, adapter);
    expect(unsafeUrl.published).toBe(false);
    expect(unsafeUrl.ambiguous).toBe(true);
  });

  it('resolves fields via label: selector and marks Post button ready for review without submitting', async () => {
    document.body.innerHTML = `
      <form id="live-board-form">
        <label for="job-title-input">Job Title</label>
        <input id="job-title-input" type="text" />
        <button id="post-job-btn" type="submit">Post Job</button>
      </form>
    `;

    const submitSpy = vi.fn((e: Event) => e.preventDefault());
    document.getElementById('live-board-form')!.addEventListener('submit', submitSpy);

    const labelAdapter = {
      ...adapter,
      fieldMappings: [
        {
          boardFieldId: 'jobTitle',
          boardFieldLabel: 'Job Title',
          atsField: 'title' as const,
          selector: 'label:Job Title',
          type: 'text' as const,
          required: true,
        },
      ],
    };

    const result = await fillFormWithAdapter(document, labelAdapter, {
      jobTitle: 'Senior Backend Engineer',
    });

    expect(result.filledFields).toEqual(['jobTitle']);
    expect(result.unfilledFields).toHaveLength(0);
    expect((document.getElementById('job-title-input') as HTMLInputElement).value).toBe(
      'Senior Backend Engineer'
    );
    expect(document.getElementById('post-job-btn')?.getAttribute('data-ats-ready-to-post')).toBe('true');
    expect(submitSpy).not.toHaveBeenCalled();
  });

  it('skips missing label: selectors without throwing and clicks pill-button choices like Indeed Step 2', async () => {
    document.body.innerHTML = `
      <form id="indeed-step-2">
        <h1>Add hiring details</h1>
        <div class="field-block">
          <div>Job type *</div>
          <div>
            <button id="pill-ft" type="button">+ Full-time</button>
            <button id="pill-pt" type="button">+ Part-time</button>
            <button id="pill-contract" type="button">+ Contractual / Temporary</button>
          </div>
        </div>
        <div class="field-block">
          <label for="indeed-hires">Number of people to hire in the next 30 days *</label>
          <input id="indeed-hires" type="number" value="0" />
        </div>
        <button id="continue-btn" type="button">Continue</button>
      </form>
    `;

    const fullTimeClick = vi.fn();
    document.getElementById('pill-ft')!.addEventListener('click', fullTimeClick);

    const indeedStepAdapter = {
      ...adapter,
      fieldMappings: [
        {
          boardFieldId: 'jobTitle',
          boardFieldLabel: 'Job title',
          atsField: 'title',
          selector: 'label:Job title',
          type: 'text' as const,
          required: true,
        },
        {
          boardFieldId: 'indeedJobType',
          boardFieldLabel: 'Job type',
          atsField: 'employmentType',
          selector: 'label:Job type',
          type: 'choice' as const,
          required: false,
        },
        {
          boardFieldId: 'indeedHiresCount',
          boardFieldLabel: 'Number of people to hire in the next 30 days',
          atsField: 'boardDetails.hiresCount',
          selector: 'label:Number of people to hire',
          type: 'text' as const,
          required: false,
        },
      ],
    };

    const result = await fillFormWithAdapter(document, indeedStepAdapter, {
      jobTitle: 'Backend Engineer',
      indeedJobType: 'Full-time',
      indeedHiresCount: '1',
    });

    expect(result.filledFields).toEqual(['indeedJobType', 'indeedHiresCount']);
    expect(result.unfilledFields.map((u) => u.boardFieldId)).toEqual(['jobTitle']);
    expect(fullTimeClick).toHaveBeenCalledTimes(1);
    expect((document.getElementById('indeed-hires') as HTMLInputElement).value).toBe('1');
  });
});

