export const SITE = {
  name: 'Yash Singh',
  role: 'AI Engineer · agents and AI backend systems · Hyderabad',
  email: 'yashs3326@gmail.com',
  github: 'https://github.com/yash-vrdhan',
  linkedin: 'https://www.linkedin.com/in/yash-singh14',
  medium: 'https://medium.com/@yashs3326',
};

export const CLUSTER_COLOR: Record<string, string> = {
  agents: '#58c4dd',
  graphs: '#5cd0b3',
  systems: '#fc6255',
  sidequests: '#ff9f43',
  writing: '#e8e3d6',
};

export const CLUSTER_LABEL: Record<string, string> = {
  agents: 'Agents in production',
  graphs: 'Knowledge graphs',
  systems: 'Systems from scratch',
  sidequests: 'Side quests',
  writing: 'Teaching and writing',
};

/** URL for any node id, by collection. */
export function nodeUrl(collection: string, id: string): string {
  switch (collection) {
    case 'projects': return `/projects/${id}/`;
    case 'writing': return `/writing/${id}/`;
    case 'sidequests': return `/side-quests/${id}/`;
    case 'roles': return `/story/#${id}`;
    default: return '/';
  }
}
