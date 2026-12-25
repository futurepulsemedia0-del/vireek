import type { MailStream } from "../../mail/sender.ts";
import type { Item, SkeletonData } from "../renderSkeleton.ts";

export type EmailCategory = "security" | "transactional" | "lifecycle" | "marketing";

export interface Copy {
  subject: string;
  preheader: string;
  status_label: string;
  title: string;
  intro: string;
  cta_label?: string;
  help_url?: string;
  steps?: Item[];
  [extra: string]: string | number | Item[] | undefined;
}

export interface EmailTemplate<D extends SkeletonData = SkeletonData> {
  key: string;
  stream: MailStream;
  category: EmailCategory;
  skeleton: string;
  dedupeKey(data: D): string;
  copy: { en: (data: D) => Copy };
  sample: D;
}

export const defineEmail = <D extends SkeletonData>(t: EmailTemplate<D>): EmailTemplate<D> => t;
