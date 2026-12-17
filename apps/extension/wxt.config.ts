import { defineConfig } from 'wxt';

export default defineConfig({
  extensionApi: 'chrome',
  manifest: {
    name: 'AiQod Recruit ATS Job Poster',
    version: '0.2.0',
    description:
      'Assists recruiters by filling supported job board forms from AiQod Recruit ATS while keeping final publishing manual.',
    permissions: ['storage', 'activeTab', 'scripting'],
    optional_host_permissions: [
      'https://www.linkedin.com/*',
      'https://*.naukri.com/*',
      'https://employers.indeed.com/*',
      'https://*.indeed.com/*',
      'https://unstop.com/*',
      'https://internshala.com/*',
      'https://*.hiremee.co.in/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
    host_permissions: [
      'http://localhost:4200/*',
      'http://127.0.0.1:4200/*',
      'http://localhost:8000/*',
      'http://127.0.0.1:8000/*',
      'http://localhost:3000/*',
      'http://127.0.0.1:3000/*',
      'https://*.run.app/*',
    ],
    externally_connectable: {
      matches: [
        'http://localhost:4200/*',
        'http://127.0.0.1:4200/*',
        'http://localhost:8000/*',
        'http://127.0.0.1:8000/*',
        'http://localhost:3000/*',
        'http://127.0.0.1:3000/*',
        'https://*.run.app/*',
      ],
    },
  },
});
