// The five suggested questions. Answers are static and hand-written from content/ facts; no model is called.
// `nodes` are node ids; build-index.mjs checks that each one exists and fails the build if not.
export const SUGGESTED = [
  {
    q: 'Has he built real agent systems?',
    a: 'Yes. At Cognida.ai he built an agentic multimodal RAG workflow and a multi-agent system, and wrote the Kubernetes manifests and pipelines for deploying AI services on AKS. His team of four also took 2nd runner-up at GDG Agentathon 2025 with A.G.E.N.T.; he wrote the Google ADK orchestration, the PDF pipeline and the execution logging.',
    nodes: ['cognida-agentic-rag', 'cognida-multi-agent', 'agent'],
  },
  {
    q: 'Can he go low level?',
    a: 'Yes. Lattice is a C++17 vector search engine with Flat and HNSW indexes, persistence and a plain C API, compiled to a 93 KB (gzipped) WebAssembly module. On SIFT 100k, HNSW reaches recall@10 of 0.984 at 14,038 QPS, 25.7x Flat. GhostChat adds signed UDP discovery and end-to-end crypto over UDP and TCP.',
    nodes: ['lattice', 'ghostchat'],
  },
  {
    q: 'Does he know knowledge graphs?',
    a: 'Yes. At Cognida.ai he built a temporal, incremental knowledge graph from unstructured data, and he wrote "The RAG design flaw" on when Graph RAG is the right tool and when it is over-engineering. This site\'s own map has a graph mode that answers by following typed edges.',
    nodes: ['cognida-knowledge-graph', 'rag-design-flaw'],
  },
  {
    q: 'Can he explain things clearly?',
    a: 'That is what his writing is for. "Draw it on one sheet of paper" is a three-part series on when to use a workflow, one LLM call or a full agent loop, and "The RAG design flaw" on Medium explains which kind of RAG fits which problem. Each piece comes with a decision rule and a worked example.',
    nodes: ['draw-it-on-one-sheet/part-1', 'rag-design-flaw'],
  },
  {
    q: 'What does he do outside work?',
    a: 'Lo-fi music: he installed FL Studio at school, made tracks by ear, and is now learning theory one chord at a time with a MIDI controller. He also reads research until it clicks (one rabbit hole became Lattice) and watches anime: Naruto for the growth-as-gradient-descent idea, Attack on Titan for the freedom to choose the hard problem.',
    nodes: ['lofi', 'research-rabbit-holes', 'naruto'],
  },
];
