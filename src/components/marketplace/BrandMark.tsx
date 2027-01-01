import type { ComponentType } from 'react';
import {
  GoogleCalendarMark, HubSpotMark, InitialMark, QuickBooksMark,
  SalesforceMark, SlackMark, StripeMark,
} from '@/components/brand/thirdPartyLogos';
import { JobberMark, Microsoft365Mark, ServiceTitanMark } from '@/components/brand/fieldServiceMarks';

const MARKS: Record<string, ComponentType<{ className?: string }>> = {
  quickbooks: QuickBooksMark,
  'google-calendar': GoogleCalendarMark,
  stripe: StripeMark,
  hubspot: HubSpotMark,
  salesforce: SalesforceMark,
  slack: SlackMark,
  'microsoft-365': Microsoft365Mark,
  jobber: JobberMark,
  servicetitan: ServiceTitanMark,
};

export function BrandMark({ slug, name }: { slug: string; name: string }) {
  const Mark = MARKS[slug];
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-bg-primary text-text-primary">
      {Mark ? <Mark className="h-7 w-7" /> : <InitialMark name={name} />}
    </span>
  );
}
