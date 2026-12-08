/**
 * The milestones on the descent. `at` is the position along the path (0 = start, 1 = now).
 * Bodies follow the site rules: what I built and learned, no company numbers.
 */
export interface Milestone {
  id: string; // anchor id on /story/, matches the role node id where one exists
  when: string;
  short: string; // short label on the loss surface
  title: string;
  body: string;
  learned: string[];
  href: string;
  linkLabel: string;
  at: number;
}

export const MILESTONES: Milestone[] = [
  {
    id: 'chandigarh-university',
    when: 'Aug 2021',
    short: 'College',
    title: 'Start: B.E. in Computer Science',
    body:
      'Everything starts at a high point on the surface. I could write code, but I could not yet tell a good design from a lucky one. College projects were my first noisy gradient steps.',
    learned: ['Fundamentals', 'Shipping small projects', 'Reading errors'],
    href: '/story/#chandigarh-university',
    linkLabel: 'Read this step',
    at: 0,
  },
  {
    id: 'ibm-fullstack',
    when: '2023',
    short: 'Full stack',
    title: 'IBM Full Stack certificate',
    body:
      'React, Node and REST gave me the whole picture of a web product. I noticed I kept drifting toward the backend, where the interesting constraints live.',
    learned: ['REST design', 'Node', 'I like backends'],
    href: '/story/#ibm-fullstack',
    linkLabel: 'Read this step',
    at: 0.12,
  },
  {
    id: 'cognida-intern',
    when: 'Jan 2025',
    short: 'Intern',
    title: 'SDE intern, Cognida.ai',
    body:
      'I built a multi-agent system with AutoGen, with a developer agent and a tester agent checking each other. I also worked on an interview platform where models generate and score questions.',
    learned: ['Agent roles', 'Evaluating LLM output', 'Working in a team'],
    href: '/story/#cognida-intern',
    linkLabel: 'Read this step',
    at: 0.26,
  },
  {
    id: 'cognida-sde',
    when: 'Jul 2025',
    short: 'SDE',
    title: 'Software Developer, AI Solutions',
    body:
      'The problem was turning messy documents into something you can query over time. I designed a temporal knowledge graph, an agentic multimodal RAG workflow, and the Kubernetes pipelines to run it.',
    learned: ['Temporal graphs', 'Agentic RAG', 'Deploying what I build'],
    href: '/story/#cognida-sde',
    linkLabel: 'Read this step',
    at: 0.4,
  },
  {
    id: 'gdg-agentathon',
    when: 'Dec 2025',
    short: 'Agentathon',
    title: 'GDG Agentathon, 2nd runner-up',
    body:
      'With a team of four I built A.G.E.N.T., a multi-agent audit pipeline on Google ADK. My part was the orchestration, the PDF pipeline and the execution logs that make each decision traceable.',
    learned: ['Orchestration', 'Evidence trails', 'Team delivery'],
    href: '/projects/agent/',
    linkLabel: 'Open the project',
    at: 0.52,
  },
  {
    id: 'rag-design-flaw',
    when: 'Jan 2026',
    short: 'Writing',
    title: 'I wrote down "The RAG design flaw"',
    body:
      'Explaining a failure mode is the fastest way to find out whether you understand it. Writing it forced me to say when retrieval is the wrong tool, not only how to build it.',
    learned: ['Teaching as debugging', 'When, not just how'],
    href: '/writing/rag-design-flaw/',
    linkLabel: 'Read the article',
    at: 0.64,
  },
  {
    id: 'lattice-ghostchat',
    when: '2026',
    short: 'Lattice',
    title: 'Lattice and GhostChat',
    body:
      'I wanted to understand the tools I rely on, so I built a vector search engine in C++ and an encrypted peer to peer messenger. Building from scratch is the slowest and most reliable way I learn.',
    learned: ['HNSW', 'WebAssembly', 'Gossip and E2E crypto'],
    href: '/projects/lattice/',
    linkLabel: 'Open Lattice',
    at: 0.78,
  },
  {
    id: 'next',
    when: 'Next',
    short: 'Durable',
    title: 'Durable agents',
    body:
      'The next step is agents that survive failure: checkpoints, cached repeated calls, and evals that run in CI. The surface is never flat, which is the fun part.',
    learned: ['Checkpoints', 'Caching', 'Evals in CI'],
    href: '/writing/',
    linkLabel: 'Follow the writing',
    at: 1,
  },
];
