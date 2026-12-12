import type {
  ActiveWorkspaceTask,
  AutomationRule,
  IntegrationItem,
  LibraryFile,
  NotificationSettings,
  PreferenceSettings,
  PrivacySettings,
  ProfileSettings,
  RecentTask,
  ScheduleItem,
  WorkspaceNotification,
  WorkspaceSkill,
  WorkspaceTab,
} from '../types/orbit.ts';

const SEED_DESIGN_POSTER_V1_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1200" width="900" height="1200"><rect width="900" height="1200" fill="#F7F5F2"/><rect x="72" y="190" width="756" height="860" rx="32" fill="#FFFFFF" stroke="#E5E3DE" stroke-width="3"/><circle cx="450" cy="480" r="140" fill="none" stroke="#111111" stroke-width="18"/><circle cx="450" cy="480" r="44" fill="#111111"/><rect x="130" y="710" width="640" height="110" rx="20" fill="#FAF9F6" stroke="#E5E3DE" stroke-width="2"/><text x="166" y="762" fill="#111111" font-family="sans-serif" font-size="32" font-weight="700">Draft Monochrome Spec · v1</text><text x="166" y="798" fill="#6E6E6A" font-family="sans-serif" font-size="22">Baseline grid and neutral surface pass</text></svg>`;

const SEED_DESIGN_POSTER_V2_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1200" width="900" height="1200"><defs><linearGradient id="seedBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FAF9F6"/><stop offset="65%" stop-color="#F2F7F6"/><stop offset="100%" stop-color="#EDE9F8"/></linearGradient><linearGradient id="ringTeal" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#06B6D4"/><stop offset="100%" stop-color="#0D7A6F"/></linearGradient><linearGradient id="ringLav" x1="1" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#A855F7"/><stop offset="100%" stop-color="#6E56CF"/></linearGradient></defs><rect width="900" height="1200" fill="url(#seedBg)"/><circle cx="720" cy="240" r="180" fill="#0D7A6F" opacity="0.08"/><circle cx="180" cy="980" r="220" fill="#6E56CF" opacity="0.08"/><rect x="68" y="210" width="764" height="840" rx="36" fill="#FFFFFF" stroke="#E5E3DE" stroke-width="2.5"/><circle cx="450" cy="450" r="138" fill="none" stroke="url(#ringLav)" stroke-width="22"/><circle cx="450" cy="450" r="102" fill="none" stroke="url(#ringTeal)" stroke-width="18" stroke-dasharray="480 120"/><circle cx="450" cy="450" r="32" fill="#0F172A"/><circle cx="450" cy="450" r="11" fill="#FFFFFF"/><rect x="120" y="655" width="204" height="154" rx="22" fill="#FAF9F6" stroke="#E5E3DE" stroke-width="2"/><rect x="142" y="678" width="160" height="56" rx="14" fill="#FAF9F6" stroke="#E5E3DE"/><text x="142" y="766" fill="#111111" font-family="sans-serif" font-size="22" font-weight="700">Cream</text><text x="142" y="792" fill="#6E6E6A" font-family="monospace" font-size="18">#FAF9F6</text><rect x="348" y="655" width="204" height="154" rx="22" fill="#FAF9F6" stroke="#E5E3DE" stroke-width="2"/><rect x="370" y="678" width="160" height="56" rx="14" fill="#0D7A6F"/><text x="370" y="766" fill="#111111" font-family="sans-serif" font-size="22" font-weight="700">Orbit Teal</text><text x="370" y="792" fill="#6E6E6A" font-family="monospace" font-size="18">#0D7A6F</text><rect x="576" y="655" width="204" height="154" rx="22" fill="#FAF9F6" stroke="#E5E3DE" stroke-width="2"/><rect x="598" y="678" width="160" height="56" rx="14" fill="#EDE9F8" stroke="#6E56CF"/><text x="598" y="766" fill="#111111" font-family="sans-serif" font-size="22" font-weight="700">Lavender</text><text x="598" y="792" fill="#6E6E6A" font-family="monospace" font-size="18">#6E56CF</text><rect x="120" y="845" width="660" height="148" rx="24" fill="#0F172A"/><text x="156" y="905" fill="#FFFFFF" font-family="sans-serif" font-size="28" font-weight="700">Plus Jakarta Sans · Tabular Numerals</text><text x="156" y="948" fill="#2DD4BF" font-family="monospace" font-size="21">WCAG 4.5:1 Contrast Verified · Dual-Ring Mark</text></svg>`;

const SEED_DESIGN_POSTER_V1_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SEED_DESIGN_POSTER_V1_SVG)}`;
const SEED_DESIGN_POSTER_V2_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SEED_DESIGN_POSTER_V2_SVG)}`;

export const INITIAL_TABS: WorkspaceTab[] = [
  { id: 'tab-orbit-main', title: 'Orbit', view: 'tasks' },
];

export const INITIAL_RECENT_TASKS: RecentTask[] = [
  {
    id: 'task-q2-marketing',
    title: 'Q2 marketing plan',
    prompt: 'Review Q2 marketing budget allocations and draft launch milestones across channels.',
    updatedAt: 'Today, 10:15 AM',
    status: 'Completed',
    outputSummary:
      'Prepared a 6-week Q2 launch roadmap balancing organic content, partner co-marketing, and paid search with a 15% reserve for mid-quarter experiments.',
    outputHighlights: [
      'Reallocate 18% of underperforming display spend into technical product tutorials and webinar co-hosts.',
      'Lock brand asset kit by May 2 using guidelines from Brand guidelines.pdf.',
      'Schedule weekly Friday KPI check-ins with Growth and Product Marketing leads.',
    ],
    outputSources: ['Brand guidelines.pdf', 'Market research.xlsx', 'Slack #growth-ops'],
    artifact: {
      id: 'art-seed-q2-marketing',
      title: 'Q2 Marketing Launch Plan',
      kind: 'slides',
      version: 2,
      updatedAt: 'Today, 10:15 AM',
      content:
        '# Q2 Marketing Launch Plan\n\n- **Slide 1 — Executive Summary**: 6-week launch cadence balancing organic, partner co-marketing, and paid search.\n- **Slide 2 — Budget Shift**: Reallocate 18% display spend into developer tutorials and joint webinars.\n- **Slide 3 — Asset Kit Lock**: Finalize visual system by May 2 against Brand guidelines.pdf.\n- **Slide 4 — Weekly Cadence**: Friday KPI reviews measuring qualified workspace activations.',
      slides: [
        {
          id: 'slide-q2-1',
          kicker: '01 · Overview',
          title: 'Q2 Launch Objectives & Guardrails',
          bullets: [
            'Target 35% quarter-over-quarter growth in qualified team workspaces.',
            'Maintain a 15% experimentation reserve for high-converting launch channels.',
            'Align messaging across organic content, partner campaigns, and paid search.',
          ],
          note: 'Grounded in Market research.xlsx and #growth-ops channel notes.',
        },
        {
          id: 'slide-q2-2',
          kicker: '02 · Allocation',
          title: 'Channel Reallocation Strategy',
          bullets: [
            'Shift 18% from low-converting display placements into technical product tutorials.',
            'Co-host 3 partner webinars targeting security-conscious enterprise ops teams.',
            'Preserve high-intent brand search defense throughout May and June.',
          ],
          note: 'Projected CAC reduction of 22% based on Q1 cohort funnel efficiency.',
        },
        {
          id: 'slide-q2-3',
          kicker: '03 · Milestones',
          title: 'Creative Kit & Launch Timeline',
          bullets: [
            'May 2: Lock launch visual identity using Brand guidelines.pdf surface tokens.',
            'May 12: Publish interactive product tour and benchmark comparison matrix.',
            'May 26: Kick off webinar series with joint partner distribution.',
          ],
        },
        {
          id: 'slide-q2-4',
          kicker: '04 · Operating Rhythm',
          title: 'Weekly Friday KPI Reviews',
          bullets: [
            'Track workspace trial-to-team conversion and weekly active retention.',
            'Audit creative performance every Friday and deploy experiment reserve dynamically.',
            'Circulate automated executive digests via Growth Leads review.',
          ],
        },
      ],
    },
  },
  {
    id: 'task-competitor',
    title: 'Competitor research',
    prompt: 'Analyze top 4 workspace AI competitors across pricing, integrations, and enterprise controls.',
    updatedAt: 'Yesterday',
    status: 'Completed',
    outputSummary:
      'Benchmarked 4 enterprise AI agent workspaces across seat pricing, data retention policies, and native Google Workspace / Slack connectors.',
    outputHighlights: [
      'Orbit leads on transparent pre-send review approvals and zero-training data retention defaults.',
      'Competitors average 12 native integrations; adding Linear and Jira closes the primary engineering gap.',
      'Team-tier annual pricing clusters around $24–$30/seat with usage-based automation add-ons.',
    ],
    outputSources: ['Market research.xlsx', 'Customer interview notes.pdf', 'Web search'],
    artifact: {
      id: 'art-seed-competitor',
      title: 'Workspace AI Competitor Matrix',
      kind: 'table',
      version: 1,
      updatedAt: 'Yesterday',
      content: [
        '# Workspace AI Competitor Benchmark',
        '',
        '| Platform | Team Price (Annual) | Native Connectors | Pre-Send Approval Gate | Data Retention Default |',
        '| --- | --- | --- | --- | --- |',
        '| Orbit Workspace | $24 / seat / mo | 8 core + Composio MCP | Built-in default | Zero-training (12 mo) |',
        '| Manus Workspace | $39 / seat / mo | 10 native | Manual prompt only | Enterprise opt-out |',
        '| Claude Enterprise | $30 / seat / mo | 12 native | Partial tool confirm | Zero-training (Enterprise) |',
        '| Notion AI | $28 / seat / mo | 9 native | Not supported | Workspace opt-out |',
      ].join('\n'),
      tableData: {
        headers: [
          'Platform',
          'Team Price (Annual)',
          'Native Connectors',
          'Pre-Send Approval Gate',
          'Data Retention Default',
        ],
        rows: [
          ['Orbit Workspace', '$24 / seat / mo', '8 core + Composio MCP', 'Built-in default', 'Zero-training (12 mo)'],
          ['Manus Workspace', '$39 / seat / mo', '10 native', 'Manual prompt only', 'Enterprise opt-out'],
          ['Claude Enterprise', '$30 / seat / mo', '12 native', 'Partial tool confirm', 'Zero-training (Enterprise)'],
          ['Notion AI', '$28 / seat / mo', '9 native', 'Not supported', 'Workspace opt-out'],
        ],
      },
    },
  },
  {
    id: 'task-design-system',
    title: 'Design system updates',
    prompt: 'Audit component token alignment and summarize typography changes from Brand guidelines.pdf.',
    updatedAt: 'Nov 24, 2026',
    status: 'Completed',
    outputSummary:
      'Audited Orbit workspace UI tokens against Brand guidelines.pdf and compiled 3 surface and accessibility adjustments for Q2, along with a live Design View visual spec.',
    outputHighlights: [
      'Standardize warm alabaster sidebar surface (#F7F5F2) and 1px hairline border (#E5E3DE) across drawers.',
      'Pair Plus Jakarta Sans headings with tabular numerals on all dates, counts, and metric cells.',
      'Enforce 4.5:1 text contrast on lavender active states (#EDE9F8 background with #2E2348 text).',
    ],
    outputSources: ['Brand guidelines.pdf', 'Product roadmap.docx'],
    artifact: {
      id: 'art-seed-design-system',
      title: 'Orbit 2.0 Token Specimen',
      kind: 'image',
      version: 2,
      updatedAt: 'Nov 24, 2026',
      aspectRatio: '3:4',
      imageSize: '1K',
      imageModel: 'Design View Seed',
      content:
        'Generated **Orbit 2.0 Token Specimen** (`3:4`) in **Design View** highlighting Warm Cream (`#FAF9F6`), Orbit Teal (`#0D7A6F`), and Focus Lavender (`#6E56CF`). Use **Mark**, **Mask**, **Text**, **Remove BG**, **SVG**, or **Compare** against `v1`.',
      imageUrl: SEED_DESIGN_POSTER_V2_URL,
      svgContent: SEED_DESIGN_POSTER_V2_SVG,
      mimeType: 'image/svg+xml',
      textLayers: [
        {
          id: 'txt-seed-orbit-1',
          text: 'ORBIT 2.0 SYSTEM',
          xPercent: 50,
          yPercent: 8.5,
          fontSize: 28,
          color: '#111111',
          fontWeight: 'bold',
          fontFamily: 'sans',
        },
      ],
      versions: [
        {
          version: 1,
          title: 'Orbit 2.0 Token Specimen',
          kind: 'image',
          content: 'Monochrome wireframe token layout pass (v1).',
          updatedAt: 'Draft v1',
          aspectRatio: '3:4',
          imageSize: '1K',
          imageUrl: SEED_DESIGN_POSTER_V1_URL,
          svgContent: SEED_DESIGN_POSTER_V1_SVG,
        },
        {
          version: 2,
          title: 'Orbit 2.0 Token Specimen',
          kind: 'image',
          content:
            'Generated **Orbit 2.0 Token Specimen** (`3:4`) in **Design View** highlighting Warm Cream (`#FAF9F6`), Orbit Teal (`#0D7A6F`), and Focus Lavender (`#6E56CF`).',
          updatedAt: 'Color token pass',
          aspectRatio: '3:4',
          imageSize: '1K',
          imageUrl: SEED_DESIGN_POSTER_V2_URL,
          svgContent: SEED_DESIGN_POSTER_V2_SVG,
          textLayers: [
            {
              id: 'txt-seed-orbit-1',
              text: 'ORBIT 2.0 SYSTEM',
              xPercent: 50,
              yPercent: 8.5,
              fontSize: 28,
              color: '#111111',
              fontWeight: 'bold',
              fontFamily: 'sans',
            },
          ],
        },
      ],
    },
  },
];

export const INITIAL_ACTIVE_TASK: ActiveWorkspaceTask = {
  id: 'active-idle',
  title: 'Orbit agent ready',
  category: 'Workspace assistant',
  sourcesCount: 0,
  requiresReview: false,
  reviewSummary: '',
  steps: [
    {
      id: 'step-1',
      label: 'Awaiting task prompt',
      status: 'pending',
    },
    {
      id: 'step-2',
      label: 'Source context & reasoning',
      status: 'pending',
    },
    {
      id: 'step-3',
      label: 'Tool execution & artifact synthesis',
      status: 'pending',
    },
  ],
};

export const SUGGESTED_TASKS = [
  {
    id: 'suggest-research',
    title: 'Research a topic',
    description: 'Get synthesized answers from across the web',
    prompt: 'Research emerging enterprise AI workflow patterns and synthesize key takeaways with sources.',
    iconType: 'doc-teal' as const,
  },
  {
    id: 'suggest-plan',
    title: 'Plan my week',
    description: 'Create a structured plan and prioritize your tasks',
    prompt: 'Create a structured weekly schedule from my calendar events and high-priority roadmap tasks.',
    iconType: 'calendar-slate' as const,
  },
  {
    id: 'suggest-summarize',
    title: 'Summarize documents',
    description: 'Get key takeaways and action items',
    prompt: 'Summarize Product roadmap.docx and Customer interview notes.pdf into clear action items.',
    iconType: 'doc-lavender' as const,
  },
];

export const INITIAL_SCHEDULES: ScheduleItem[] = [
  {
    id: 'sched-weekly-research',
    title: 'Weekly research digest',
    cadence: 'Every Monday, 9:00 AM',
    nextRun: 'Next: Monday, 9:00 AM',
    enabled: true,
    iconType: 'doc',
    lastRunAt: 'Nov 23, 2026, 9:00 AM',
    prompt:
      'Execute scheduled job: Weekly research digest. Synthesize a concise weekly executive research digest from workspace documents and web benchmarks, highlighting high-priority findings, competitor pricing, and next actions.',
  },
  {
    id: 'sched-friday-inbox',
    title: 'Friday inbox summary',
    cadence: 'Every Friday, 4:00 PM',
    nextRun: 'Next: Friday, 4:00 PM',
    enabled: true,
    iconType: 'mail',
    lastRunAt: 'Nov 27, 2026, 4:00 PM',
    prompt:
      'Execute scheduled job: Friday inbox summary. Review incoming workspace action items, open approval gates, and outstanding deliverables for next week.',
  },
  {
    id: 'sched-monthly-checkin',
    title: 'Monthly project check-in',
    cadence: 'First day of month, 10:00 AM',
    nextRun: 'Next: Dec 1, 2026, 10:00 AM',
    enabled: true,
    iconType: 'calendar',
    lastRunAt: 'Nov 1, 2026, 10:00 AM',
    prompt:
      'Execute scheduled job: Monthly project check-in. Review overall product roadmap milestones, team priorities, and deliverable timelines for the upcoming month.',
  },
];

export const INITIAL_AUTOMATIONS: AutomationRule[] = [
  {
    id: 'auto-1',
    trigger: 'When a file is added',
    action: 'summarize it',
    enabled: true,
    runCount: 14,
  },
  {
    id: 'auto-2',
    trigger: 'When a task is shared',
    action: 'tag workspace owners',
    enabled: false,
    runCount: 3,
  },
  {
    id: 'auto-3',
    trigger: 'When a meeting ends',
    action: 'draft follow-up notes',
    enabled: true,
    runCount: 9,
  },
];

export const INITIAL_LIBRARY_FILES: LibraryFile[] = [
  {
    id: 'file-brand-guidelines',
    name: 'Brand guidelines.pdf',
    typeLabel: 'PDF document',
    extension: 'PDF',
    addedDate: 'Nov 20, 2026',
    location: 'In workspace',
    sizeLabel: '2.4 MB',
    mimeType: 'application/pdf',
    summary:
      'Visual identity standards covering the Orbit dual-ring mark, warm neutral surfaces, typography pairing, and tone of voice.',
    content: [
      '# Orbit Brand Guidelines (v2.4)',
      '',
      '## 1. Brand Mark & Clearspace',
      '- Primary mark: Orbit Dual-Ring Mark (outer orbital path + centered core dot).',
      '- Minimum digital size: 20px icon; minimum print size: 12mm.',
      '- Clearspace rule: Maintain at least 0.5x icon diameter padding around all sides of the mark.',
      '',
      '## 2. Color Palette & Surface Tokens',
      '- Warm Cream Canvas: `#FAF9F6` (primary workspace background).',
      '- Warm Alabaster Sidebar: `#F7F5F2` with 1px hairline border `#E5E3DE`.',
      '- Primary Ink: `#111111` (headings & primary body copy); Secondary Ink: `#4A4A48`.',
      '- Orbit Teal Accent: `#0D7A6F` (active confirmation states, grounded citations, verified actions).',
      '- Focus Lavender: `#6E56CF` (interactive focus rings, Canvas badges); active pill `#EDE9F8` with `#2E2348` text.',
      '',
      '## 3. Typography & Accessibility',
      '- Headings & UI: **Plus Jakarta Sans** (weights 500, 600, 700), tight tracking (`-0.02em`) on H1/H2.',
      '- Numeric Alignment: Always apply `tabular-nums` on dates, slide counters, pricing tables, and KPI cells.',
      '- Code & Execution Logs: **JetBrains Mono** (12px–13px) for tool traces and code artifacts.',
      '- Contrast Requirement: Minimum 4.5:1 WCAG AA contrast across all light and dark surfaces.',
      '',
      '## 4. Tone of Voice',
      '- Clear, calm, and direct: lead with the concrete finding or deliverable first.',
      '- Zero hype: avoid vague superlatives; cite exact workspace sources and numbers.',
      '- Transparent governance: explicitly flag external write actions for human confirmation before dispatch.',
    ].join('\n'),
  },
  {
    id: 'file-product-roadmap',
    name: 'Product roadmap.docx',
    typeLabel: 'DOCX document',
    extension: 'DOCX',
    addedDate: 'Nov 22, 2026',
    location: 'In workspace',
    sizeLabel: '1.1 MB',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    summary:
      'Q2–Q3 delivery milestones for workspace automations, multi-source citations, and enterprise permission controls.',
    content: [
      '# Orbit Q2–Q3 Product Roadmap',
      '',
      '## Q2 Delivery Milestones',
      '- **May 15 — Multi-Turn Workspace Memory & Grounding (Owner: Jordan Diaz)**: Preserve full multi-turn conversation context, active Canvas revisions, and readable workspace file uploads across PDF, DOCX, XLSX, and Markdown.',
      '- **Jun 1 — Scoped OAuth & Pre-Send Approval Gates (Owner: Maya Lin)**: Live Composio read/write verification with mandatory human review before dispatching Slack messages, Gmail drafts, or Google Docs.',
      '- **Jun 20 — Scheduled Weekly Research Digests (Owner: Sam Patel)**: Automated Monday 9:00 AM digests synthesizing competitor updates and library changes.',
      '',
      '## Q3 Strategic Priorities',
      '- **Jul 10 — Engineering Connectors (Linear & Jira)**: Close the engineering workflow gap surfaced by 61% of interviewed teams.',
      '- **Aug 5 — Enterprise Audit Trail & Retention Controls**: Configurable 30-day to 12-month retention policies with SOC-2 compliant export logs.',
      '- **Sep 12 — Team Shared Canvas & Commenting**: Live collaborative artifact editing with version diffing.',
    ].join('\n'),
  },
  {
    id: 'file-customer-notes',
    name: 'Customer interview notes.pdf',
    typeLabel: 'PDF document',
    extension: 'PDF',
    addedDate: 'Nov 25, 2026',
    location: 'In workspace',
    sizeLabel: '840 KB',
    mimeType: 'application/pdf',
    summary:
      'Synthesized feedback from 18 workspace teams highlighting confirmation reviews and Slack digest adoption.',
    content: [
      '# Customer Interview Synthesis (18 Enterprise Teams, Q1–Q2)',
      '',
      '## Key Quantitative Signals',
      '- **14 / 18 teams (78%)** cited pre-send approval gates as the #1 reason Security/Legal approved Orbit deployment.',
      '- **11 / 18 teams (61%)** requested native Linear or Jira connectors alongside Slack and Google Drive.',
      '- Weekly automated Slack digests saved product managers an average of **4.5 hours per week**.',
      '',
      '## Representative Customer Quotes',
      '- *VP Ops, FinLedger (420 seats)*: "Knowing Orbit pauses for confirmation before posting to #exec-updates eliminated our compliance blocker."',
      '- *Head of Product, Northstar Bio*: "Being able to upload PDFs and spreadsheets and ask follow-up questions in the same Canvas thread doubled weekly adoption."',
      '- *Engineering Manager, Velox Cloud*: "We need Orbit to remember prior slides and tables in the conversation when we ask for slide 5 or pricing updates."',
    ].join('\n'),
  },
  {
    id: 'file-market-research',
    name: 'Market research.xlsx',
    typeLabel: 'XLSX spreadsheet',
    extension: 'XLSX',
    addedDate: 'Nov 27, 2026',
    location: 'In workspace',
    sizeLabel: '3.2 MB',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    summary:
      'Competitive pricing matrix, seat-tier adoption benchmarks, and integration demand survey metrics.',
    content: [
      '# Sheet 1: Competitive Pricing & Feature Benchmark',
      '',
      '| Platform | Team Price (Annual) | Native Connectors | Pre-Send Approval Gate | Zero-Training Retention Default |',
      '| --- | --- | --- | --- | --- |',
      '| Orbit Workspace | $24 / seat / mo | 8 core + Composio MCP | Built-in default | Yes (12 mo configurable) |',
      '| Manus Workspace | $39 / seat / mo | 10 native | Manual prompt only | Opt-out enterprise tier |',
      '| Claude Enterprise | $30 / seat / mo | 12 native | Partial (tool confirm) | Yes (Enterprise) |',
      '| Notion AI | $28 / seat / mo | 9 native | No | Workspace opt-out |',
      '',
      '# Sheet 2: Integration Demand Survey (n = 240 respondents)',
      '- Google Drive & Docs: 89% adoption',
      '- Slack: 84% adoption',
      '- Gmail & Calendar: 76% adoption',
      '- Linear / Jira: 61% requested next',
      '- Automated Scheduled Digests: 64% weekly active usage target',
    ].join('\n'),
  },
  {
    id: 'file-orbit-token-svg',
    name: 'Orbit Design Token Card.svg',
    typeLabel: 'SVG Image',
    extension: 'Other',
    addedDate: 'Nov 28, 2026',
    location: 'In workspace',
    sizeLabel: '48 KB',
    mimeType: 'image/svg+xml',
    summary:
      'Editable vector design specimen for the Orbit 2.0 Dual-Ring System showing Warm Cream, Orbit Teal, and Focus Lavender tokens.',
    content: SEED_DESIGN_POSTER_V2_SVG,
  },
];

export const INITIAL_INTEGRATIONS: IntegrationItem[] = [
  {
    id: 'int-google-drive',
    name: 'Google Drive',
    description: 'Access and manage your Google Drive files',
    permissionText: 'Permission: View and manage your files',
    category: 'Files',
    kind: 'oauth',
    connected: false,
    iconKey: 'google-drive',
  },
  {
    id: 'int-google-docs',
    name: 'Google Docs',
    description: 'Create, search, and edit rich documents in Google Docs',
    permissionText: 'Permission: Create and edit Google Docs documents',
    category: 'Files',
    kind: 'oauth',
    connected: false,
    iconKey: 'google-docs',
  },
  {
    id: 'int-gmail',
    name: 'Gmail',
    description: 'Connect to your Gmail to read and send emails',
    permissionText: 'Permission: Read and send emails',
    category: 'Communication',
    kind: 'oauth',
    connected: false,
    iconKey: 'gmail',
  },
  {
    id: 'int-calendar',
    name: 'Calendar',
    description: 'Access your Google Calendar',
    permissionText: 'Permission: View and manage your calendar',
    category: 'Productivity',
    kind: 'oauth',
    connected: false,
    iconKey: 'calendar',
  },
  {
    id: 'int-slack',
    name: 'Slack',
    description: 'Connect to your Slack workspace',
    permissionText: 'Permission: Read messages and send messages',
    category: 'Communication',
    kind: 'oauth',
    connected: false,
    iconKey: 'slack',
  },
  {
    id: 'int-notion',
    name: 'Notion',
    description: 'Access your Notion workspaces',
    permissionText: 'Permission: Read and manage your Notion pages',
    category: 'Productivity',
    kind: 'oauth',
    connected: false,
    iconKey: 'notion',
  },
  {
    id: 'int-web-search',
    name: 'Web search',
    description: 'Enable Orbit to search the web for up-to-date information',
    permissionText: 'Status: Enabled',
    category: 'Search',
    kind: 'toggle',
    connected: true,
    iconKey: 'web-search',
  },
  {
    id: 'int-composio',
    name: 'Composio',
    description: 'Run managed app actions and MCP tools via Composio',
    permissionText: 'Permission: Discover and execute workspace tools',
    category: 'Productivity',
    kind: 'oauth',
    connected: false,
    iconKey: 'composio',
  },
];

export const INITIAL_SKILLS: WorkspaceSkill[] = [
  {
    id: 'skill-deep-research',
    name: 'Competitive & Market Research',
    description: 'Synthesize web benchmarks, pricing matrices, and cited takeaways across sources.',
    category: 'Research',
    iconKey: 'research',
    promptTemplate:
      'Use structured competitive research: benchmark pricing, strengths, gaps, and cite every source.',
    recommendedMode: 'research',
    canvasPreferred: true,
    added: true,
    verified: true,
  },
  {
    id: 'skill-excel-model',
    name: 'Spreadsheet & Financial Model',
    description: 'Build structured tables, budget breakdowns, and multi-row comparisons in Canvas.',
    category: 'Data',
    iconKey: 'spreadsheet',
    promptTemplate:
      'Format output as a structured quantitative table with clear assumptions, totals, and variance notes.',
    recommendedMode: 'agent',
    canvasPreferred: true,
    added: true,
    verified: true,
  },
  {
    id: 'skill-slide-deck',
    name: 'Executive Slide Deck',
    description: 'Turn notes or briefs into concise, board-ready presentation slides in Canvas.',
    category: 'Documents',
    iconKey: 'slides',
    promptTemplate:
      'Create an executive slide deck with crisp kickers, 3 high-impact bullets per slide, and presenter notes.',
    recommendedMode: 'agent',
    canvasPreferred: true,
    added: true,
    verified: true,
  },
  {
    id: 'skill-code-audit',
    name: 'Code & Architecture Audit',
    description: 'Review codebases, schema designs, and API tradeoffs with concrete fixes.',
    category: 'Engineering',
    iconKey: 'code',
    promptTemplate:
      'Perform a senior engineering review covering edge cases, security, performance, and exact refactors.',
    recommendedMode: 'agent',
    canvasPreferred: true,
    added: true,
    verified: true,
  },
  {
    id: 'skill-doc-brief',
    name: 'PRD & Spec Writer',
    description: 'Draft crisp product requirements, milestones, and acceptance criteria.',
    category: 'Documents',
    iconKey: 'document',
    promptTemplate:
      'Draft a structured specification with goals, user flows, non-goals, and measurable milestones.',
    recommendedMode: 'agent',
    canvasPreferred: true,
    added: true,
    verified: true,
  },
  {
    id: 'skill-comms-draft',
    name: 'Stakeholder Update & Email',
    description: 'Compose clear weekly updates, follow-ups, and Gmail/Slack drafts for review.',
    category: 'Communication',
    iconKey: 'mail',
    promptTemplate:
      'Write a concise stakeholder update leading with outcomes, blockers, and explicit next owners.',
    recommendedMode: 'fast',
    canvasPreferred: false,
    added: false,
    verified: true,
  },
];

export const INITIAL_PRIVACY_SETTINGS: PrivacySettings = {
  confirmExternalActions: true,
  useTaskHistory: true,
  dataRetention: '12 months',
};

export const INITIAL_PROFILE_SETTINGS: ProfileSettings = {
  fullName: 'Jordan Diaz',
  email: 'jordan.diaz@orbit.ai',
  role: 'Workspace member',
  timezone: 'America/Los_Angeles (PST)',
};

export const INITIAL_PREFERENCE_SETTINGS: PreferenceSettings = {
  defaultView: 'tasks',
  responseTone: 'Balanced',
  keyboardShortcuts: true,
  theme: 'light',
  logoStyle: 'nexus',
  accentColor: 'default',
  fontSizePx: 14,
  uiDensity: 'standard',
  defaultChatMode: 'adaptive',
  runningTaskAction: 'steer',
  soundAlerts: true,
  voiceDictionary: [],
};

export const INITIAL_NOTIFICATION_SETTINGS: NotificationSettings = {
  scheduleDigests: true,
  reviewApprovals: true,
  integrationAlerts: false,
};

export const INITIAL_NOTIFICATIONS: WorkspaceNotification[] = [
  {
    id: 'notif-welcome',
    title: 'Q2 marketing plan saved to Recent tasks',
    time: 'Today, 10:15 AM',
    unread: false,
    targetView: 'tasks',
    targetTaskId: 'task-q2-marketing',
  },
  {
    id: 'notif-library',
    title: '4 workspace documents indexed in Library',
    time: 'Nov 27, 2026',
    unread: false,
    targetView: 'library',
  },
  {
    id: 'notif-sched',
    title: 'Weekly research digest schedule is active',
    time: 'Nov 23, 2026',
    unread: false,
    targetView: 'automations',
  },
];
