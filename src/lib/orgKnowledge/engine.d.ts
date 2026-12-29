import type { OrgKnowledgeData } from './data';
export declare function mountOrgKnowledge(root: ShadowRoot, data: OrgKnowledgeData, opts: {
  status: 'ok' | 'loading' | 'error' | 'offline'; lang: 'fa' | 'en'; owner: boolean; signal: AbortSignal;
  onReview: (ruleId: string, approve: boolean) => void; onOpenSop: (sopId?: string) => void;
  onLang: (lang: 'fa' | 'en') => void; onTheme: () => void; onRetry: () => void;
}): void;
