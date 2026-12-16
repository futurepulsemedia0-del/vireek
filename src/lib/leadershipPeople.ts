// Single registry for /leadership. Add a person here and the cards, "Learn more" links and
// the schema.org markup follow. Only list real people who have agreed to be listed.
import {
  FOUNDER_EMAIL,
  FOUNDER_LINKEDIN_URL,
  FOUNDER_NAME,
  FOUNDER_TITLE,
} from '@/lib/founder';

export interface LeadershipPerson {
  slug: string;
  name: string;
  title: string;
  group: 'founder' | 'team' | 'advisor';
  /** Short, factual summary for the card (2-4 sentences). */
  summary: string;
  /** 2-4 short tags shown on the card. */
  focus: string[];
  /** Compressed portrait. Always give intrinsic size so the layout never shifts. */
  photo?: { src: string; width: number; height: number };
  /** Full profile page ("Learn more"). Internal path only. */
  profileHref: string;
  linkedinUrl?: string;
  email?: string;
}

export const FOUNDER_PHOTO_CARD = { src: '/founder-studio-320.webp', width: 320, height: 400 } as const;
export const FOUNDER_PHOTO_HERO = { src: '/founder-studio-800.webp', width: 800, height: 1000 } as const;

export const LEADERSHIP_PEOPLE: readonly LeadershipPerson[] = [
  {
    slug: 'ali-sina-moradi',
    name: FOUNDER_NAME,
    title: FOUNDER_TITLE,
    group: 'founder',
    summary:
      'Ali Sina Moradi is the founder and Chief Executive Officer of Vireek, an AI-powered business operating platform for service businesses. He began building Vireek in 2026 and leads the company\u2019s vision, product direction and long-term strategy. Ali studied mathematics and physics and is self-taught in software development, search engine optimization, digital marketing, e-commerce and applied artificial intelligence.',
    focus: ['AI & automation', 'Product strategy', 'Business operating systems'],
    photo: FOUNDER_PHOTO_CARD,
    profileHref: '/founder',
    linkedinUrl: FOUNDER_LINKEDIN_URL,
    email: FOUNDER_EMAIL,
  },
];

export function peopleByGroup(group: LeadershipPerson['group']): LeadershipPerson[] {
  return LEADERSHIP_PEOPLE.filter((p) => p.group === group);
}

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}
