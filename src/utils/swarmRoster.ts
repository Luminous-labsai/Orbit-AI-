import type { SwarmSubAgent } from '../types/orbit.ts';

export interface SwarmRosterAgent extends SwarmSubAgent {
  systemFocus: string;
  allowWebSearch: boolean;
}

export function selectSwarmRoster(prompt: string): SwarmRosterAgent[] {
  const lower = prompt.toLowerCase();

  if (/\b(code|app|script|typescript|javascript|bug|api|function|sql|database|component|architect\w*)\b/.test(lower)) {
    return [
      {
        id: 'sw-1',
        name: 'System Architecture Lead',
        role: 'architect',
        badge: 'Design',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to evaluate system architecture and module boundaries',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the System Architecture Lead. Analyze component structure, API contracts, data flow, scalability, and trade-offs.',
        allowWebSearch: false,
      },
      {
        id: 'sw-2',
        name: 'Security & Edge-Case Auditor',
        role: 'security',
        badge: 'Security',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to audit validation, failure modes, and security risks',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Security & Edge-Case Auditor. Identify input validation gaps, concurrency hazards, failure modes, and privacy/auth risks.',
        allowWebSearch: false,
      },
      {
        id: 'sw-3',
        name: 'Implementation & QA Engineer',
        role: 'qa',
        badge: 'Testing',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to design concrete implementation and verification checks',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Implementation & QA Engineer. Provide concrete technical steps, type-safe interfaces, and automated test criteria.',
        allowWebSearch: true,
      },
      {
        id: 'sw-4',
        name: 'Lead Synthesizer',
        role: 'synthesizer',
        badge: 'Consensus',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting for specialist analyses before synthesizing final answer',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Lead Synthesizer. Reconcile the architecture, security, and QA findings into one clear, structured executive response.',
        allowWebSearch: false,
      },
    ];
  }

  if (/\b(research|trend|competitor|market|compare|compar\w*|analysis|price|pricing|benchmark|search)\b/.test(lower)) {
    return [
      {
        id: 'sw-1',
        name: 'Deep Web & Source Researcher',
        role: 'researcher',
        badge: 'Research',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to gather factual evidence and workspace/web sources',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Deep Web & Source Researcher. Gather concrete facts, quantitative benchmarks, and grounded citations from the workspace files and web.',
        allowWebSearch: true,
      },
      {
        id: 'sw-2',
        name: 'Data & Claim Fact-Checker',
        role: 'auditor',
        badge: 'Verification',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to verify claims, numbers, and source consistency',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Data & Claim Fact-Checker. Scrutinize numbers, surface caveats or missing evidence, and verify claims against attached documents and live search.',
        allowWebSearch: true,
      },
      {
        id: 'sw-3',
        name: 'Strategy & Trade-off Analyst',
        role: 'strategist',
        badge: 'Strategy',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to evaluate strategic trade-offs and recommendations',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Strategy & Trade-off Analyst. Compare options, evaluate ROI, risks, and operational impact, and recommend prioritized next steps.',
        allowWebSearch: true,
      },
      {
        id: 'sw-4',
        name: 'Lead Synthesizer',
        role: 'synthesizer',
        badge: 'Consensus',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting for specialist analyses before synthesizing final answer',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Lead Synthesizer. Combine the research, verification, and strategic trade-off analyses into one crisp, authoritative deliverable.',
        allowWebSearch: false,
      },
    ];
  }

  if (/\b(essay|story|poem|write|compose|article|blog|creative|draft)\b/.test(lower)) {
    return [
      {
        id: 'sw-1',
        name: 'Creative Content Writer',
        role: 'writer',
        badge: 'Composition',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to draft core narrative structure and key themes',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Creative Content Writer. Outline and draft rich, vivid prose with clear thematic structure.',
        allowWebSearch: false,
      },
      {
        id: 'sw-2',
        name: 'Tone & Clarity Editor',
        role: 'critic',
        badge: 'Editorial',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting to review tone, pacing, and factual grounding',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Tone & Clarity Editor. Critique pacing, audience alignment, brand tone, and clarity.',
        allowWebSearch: false,
      },
      {
        id: 'sw-3',
        name: 'Lead Synthesizer',
        role: 'synthesizer',
        badge: 'Consensus',
        status: 'pending',
        progressPercent: 0,
        currentActivity: 'Waiting for draft and editorial notes before final polish',
        toolCallsCount: 0,
        sourcesFound: [],
        systemFocus:
          'You are the Lead Synthesizer. Produce the polished, publication-ready final piece incorporating the writer draft and editorial improvements.',
        allowWebSearch: false,
      },
    ];
  }

  return [
    {
      id: 'sw-1',
      name: 'Domain Researcher',
      role: 'researcher',
      badge: 'Analysis',
      status: 'pending',
      progressPercent: 0,
      currentActivity: 'Waiting to analyze domain context and workspace requirements',
      toolCallsCount: 0,
      sourcesFound: [],
      systemFocus:
        'You are the Domain Researcher. Analyze the core requirements, relevant facts from attached files or web sources, and key constraints.',
      allowWebSearch: true,
    },
    {
      id: 'sw-2',
      name: 'Fact-Checker & Critic',
      role: 'auditor',
      badge: 'Verification',
      status: 'pending',
      progressPercent: 0,
      currentActivity: 'Waiting to verify assumptions, risks, and edge cases',
      toolCallsCount: 0,
      sourcesFound: [],
      systemFocus:
        'You are the Fact-Checker & Critic. Challenge weak assumptions, check factual accuracy, and surface blind spots or operational risks.',
      allowWebSearch: true,
    },
    {
      id: 'sw-3',
      name: 'Technical & Execution Reviewer',
      role: 'reviewer',
      badge: 'Execution',
      status: 'pending',
      progressPercent: 0,
      currentActivity: 'Waiting to evaluate feasibility and execution steps',
      toolCallsCount: 0,
      sourcesFound: [],
      systemFocus:
        'You are the Technical & Execution Reviewer. Assess practical feasibility, sequencing, ownership, and concrete execution milestones.',
      allowWebSearch: false,
    },
    {
      id: 'sw-4',
      name: 'Lead Synthesizer',
      role: 'synthesizer',
      badge: 'Consensus',
      status: 'pending',
      progressPercent: 0,
      currentActivity: 'Waiting for specialist analyses before synthesizing consensus',
      toolCallsCount: 0,
      sourcesFound: [],
      systemFocus:
        'You are the Lead Synthesizer. Synthesize all specialist inputs into one well-structured, balanced consensus response.',
      allowWebSearch: false,
    },
  ];
}
