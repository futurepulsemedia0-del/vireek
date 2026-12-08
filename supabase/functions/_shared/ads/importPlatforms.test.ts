// Mocked-API tests for the READ-ONLY import platforms. No network; every fetch is stubbed.
// These prove parsing, request shape and failure handling against payloads written from the public docs.
// They do NOT prove the real APIs behave this way (see "not live-verified").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deflateRawSync } from 'node:zlib';

vi.mock('npm:@supabase/supabase-js@2.57.4', () => ({ createClient: vi.fn() }));

import { moneyToCents, normalizeDay, parseCsv, readOnlyCampaign, toConversions } from './importCommon';
import { unzipFirstFile } from './zip';
import { fetchMicrosoftCampaigns, fetchMicrosoftDaily, parseMicrosoftReportCsv } from './microsoft';
import { fetchLinkedinCampaigns, fetchLinkedinDaily, parseLinkedinAnalytics } from './linkedin';
import { exchangeTiktokCode, fetchTiktokCampaigns, fetchTiktokDaily, parseTiktokReport } from './tiktok';
import { importFromPlatform } from './platforms';

const env: Record<string, string> = {};
beforeEach(() => {
  (globalThis as any).Deno = { env: { get: (k: string) => env[k] } };
  Object.assign(env, { LINKEDIN_API_VERSION: '202601', MICROSOFT_ADS_DEVELOPER_TOKEN: 'dev', TIKTOK_ADS_APP_ID: 'app', TIKTOK_ADS_APP_SECRET: 'sec' });
});
afterEach(() => { vi.unstubAllGlobals(); for (const k of Object.keys(env)) delete env[k]; });

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const stubFetch = (fn: (url: string, init?: RequestInit) => Response | Promise<Response>) => {
  const mock = vi.fn(async (url: string | URL, init?: RequestInit) => fn(String(url), init));
  vi.stubGlobal('fetch', mock);
  return mock;
};

describe('importCommon', () => {
  it('converts money and counts defensively', () => {
    expect(moneyToCents('12.34')).toBe(1234);
    expect(moneyToCents('-5')).toBe(0);
    expect(moneyToCents('abc')).toBe(0);
    expect(toConversions('')).toBeNull();
    expect(toConversions('2.456')).toBe(2.46);
    expect(toConversions('-1')).toBeNull();
  });
  it('normalizes days and parses quoted CSV', () => {
    expect(normalizeDay('2026-11-20 00:00:00')).toBe('2026-11-20');
    expect(normalizeDay('11/5/2026')).toBe('2026-11-05');
    expect(normalizeDay('nope')).toBeNull();
    expect(parseCsv('a,b\r\n"x,1","he said ""hi"""\r\n')).toEqual([['a', 'b'], ['x,1', 'he said "hi"']]);
  });
  it('import campaigns are never budget editable', () => {
    const c = readOnlyCampaign({ external_id: '1', name: 'n', status: 'enabled' });
    expect(c).toMatchObject({ budget_editable: false, daily_budget_cents: null, external_budget_ref: null });
  });
});

describe('zip', () => {
  const makeZip = (name: string, content: string, method: 0 | 8) => {
    const raw = Buffer.from(content);
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const nameB = Buffer.from(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8); local.writeUInt16LE(nameB.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(method, 10); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(raw.length, 24); cd.writeUInt16LE(nameB.length, 28); cd.writeUInt32LE(0, 42);
    const cdOffset = 30 + nameB.length + data.length;
    const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(46 + nameB.length, 12); eocd.writeUInt32LE(cdOffset, 16);
    return new Uint8Array(Buffer.concat([local, nameB, data, cd, nameB, eocd]));
  };
  it('reads deflated and stored entries', async () => {
    expect(new TextDecoder().decode(await unzipFirstFile(makeZip('r.csv', 'hello,world', 8)))).toBe('hello,world');
    expect(new TextDecoder().decode(await unzipFirstFile(makeZip('r.csv', 'plain', 0)))).toBe('plain');
  });
  it('rejects non-zip input', async () => {
    await expect(unzipFirstFile(new Uint8Array(100))).rejects.toThrow(/Not a ZIP/);
  });
});

describe('Microsoft Ads', () => {
  const csv = 'TimePeriod,CampaignId,Impressions,Clicks,Spend,Conversions\n2026-11-20,111,1000,25,12.5,2\n2026-11-21,111,900,20,10.0,\nMicrosoft Advertising,,,,,\n';
  it('parses a report by header name and skips footer lines', () => {
    expect(parseMicrosoftReportCsv(csv)).toEqual([
      { external_id: '111', day: '2026-11-20', impressions: 1000, clicks: 25, cost_cents: 1250, conversions: 2 },
      { external_id: '111', day: '2026-11-21', impressions: 900, clicks: 20, cost_cents: 1000, conversions: null },
    ]);
  });
  it('maps campaigns as read-only', async () => {
    stubFetch(() => jsonRes({ Campaigns: [{ Id: 111, Name: 'A', Status: 'Active' }, { Id: 222, Name: 'B', Status: 'Paused' }, { Id: 333, Name: 'C', Status: 'Deleted' }] }));
    const out = await fetchMicrosoftCampaigns('tok', '9', '5');
    expect(out.map((c) => [c.external_id, c.status, c.budget_editable])).toEqual([['111', 'enabled', false], ['222', 'paused', false]]);
  });
  it('submits, polls, downloads and unzips a report; sends only read calls', async () => {
    const zipBytes = (() => { const raw = Buffer.from(csv); const d = deflateRawSync(raw); const n = Buffer.from('r.csv');
      const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26);
      const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28);
      const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(30 + n.length + d.length, 16);
      return Buffer.concat([l, n, d, c, n, e]); })();
    let polls = 0;
    const f = stubFetch((url) => {
      if (url.endsWith('/GenerateReport/Submit')) return jsonRes({ ReportRequestId: 'rid' });
      if (url.endsWith('/GenerateReport/Poll')) return jsonRes({ ReportRequestStatus: ++polls < 2 ? { Status: 'Pending' } : { Status: 'Success', ReportDownloadUrl: 'https://dl.example/report.zip' } });
      if (url === 'https://dl.example/report.zip') return new Response(zipBytes);
      return jsonRes({}, 404);
    });
    const rows = await fetchMicrosoftDaily('tok', '9', '5', '2026-11-01', '2026-11-26', { pollMs: 0 });
    expect(rows).toHaveLength(2);
    const submit = f.mock.calls.find((c) => String(c[0]).endsWith('/Submit'))!;
    const body = JSON.parse(String(submit[1]!.body));
    expect(body.ReportRequest.Time.CustomDateRangeStart).toEqual({ Day: 1, Month: 11, Year: 2026 });
    expect((submit[1]!.headers as Record<string, string>).DeveloperToken).toBe('dev');
    expect(f.mock.calls.every((c) => !/Update|Delete|Add/.test(String(c[0])))).toBe(true);
  });
  it('fails clearly when the report errors or never finishes', async () => {
    stubFetch((url) => url.endsWith('/Submit') ? jsonRes({ ReportRequestId: 'r' }) : jsonRes({ ReportRequestStatus: { Status: 'Error' } }));
    await expect(fetchMicrosoftDaily('t', '9', null, '2026-11-01', '2026-11-02', { pollMs: 0 })).rejects.toThrow(/failed/);
    stubFetch((url) => url.endsWith('/Submit') ? jsonRes({ ReportRequestId: 'r' }) : jsonRes({ ReportRequestStatus: { Status: 'Pending' } }));
    await expect(fetchMicrosoftDaily('t', '9', null, '2026-11-01', '2026-11-02', { pollMs: 0, maxPolls: 2 })).rejects.toThrow(/timed out/);
  });
});

describe('LinkedIn Ads', () => {
  it('parses analytics rows (pivot URN, daily date, cost, conversions)', () => {
    expect(parseLinkedinAnalytics({ elements: [
      { pivotValues: ['urn:li:sponsoredCampaign:555'], dateRange: { start: { year: 2026, month: 11, day: 3 } }, impressions: 10, clicks: 2, costInLocalCurrency: '4.50', externalWebsiteConversions: 1 },
      { pivotValues: ['urn:li:sponsoredCampaign:bad'], dateRange: { start: { year: 2026, month: 11, day: 3 } } },
    ] })).toEqual([{ external_id: '555', day: '2026-11-03', impressions: 10, clicks: 2, cost_cents: 450, conversions: 1 }]);
  });
  it('requires LINKEDIN_API_VERSION (no silent default) and sends version headers', async () => {
    delete env.LINKEDIN_API_VERSION;
    stubFetch(() => jsonRes({ elements: [] }));
    await expect(fetchLinkedinCampaigns('t', '1')).rejects.toThrow(/LINKEDIN_API_VERSION/);
    env.LINKEDIN_API_VERSION = '202601';
    const f = stubFetch(() => jsonRes({ elements: [] }));
    await fetchLinkedinDaily('t', '42', '2026-11-01', '2026-11-26');
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toContain('accounts=List(urn%3Ali%3AsponsoredAccount%3A42)');
    expect(String(url)).toContain('dateRange=(start:(year:2026,month:11,day:1),end:(year:2026,month:11,day:26))');
    expect((init!.headers as Record<string, string>)['Linkedin-Version']).toBe('202601');
  });
  it('pages campaigns and drops removed ones', async () => {
    let n = 0;
    stubFetch(() => jsonRes(n++ === 0
      ? { elements: [{ id: 1, name: 'A', status: 'ACTIVE' }], metadata: { nextPageToken: 'p2' } }
      : { elements: [{ id: 2, name: 'B', status: 'REMOVED' }, { id: 3, name: 'C', status: 'PAUSED' }] }));
    expect((await fetchLinkedinCampaigns('t', '1')).map((c) => [c.external_id, c.status])).toEqual([['1', 'enabled'], ['3', 'paused']]);
  });
});

describe('TikTok Ads', () => {
  it('parses report rows', () => {
    expect(parseTiktokReport([{ dimensions: { campaign_id: '77', stat_time_day: '2026-11-20 00:00:00' }, metrics: { spend: '3.21', impressions: '100', clicks: '4', conversion: '1' } }, { dimensions: { campaign_id: 'x', stat_time_day: '2026-11-20' } }]))
      .toEqual([{ external_id: '77', day: '2026-11-20', impressions: 100, clicks: 4, cost_cents: 321, conversions: 1 }]);
  });
  it('treats HTTP 200 with a non-zero code as an error, and auth errors as reconnect-required', async () => {
    stubFetch(() => jsonRes({ code: 40002, message: 'Invalid parameter' }));
    await expect(fetchTiktokCampaigns('t', '1')).rejects.toThrow(/Invalid parameter/);
    stubFetch(() => jsonRes({ code: 40105, message: 'Access token is invalid' }));
    await expect(fetchTiktokCampaigns('t', '1')).rejects.toThrow(/reconnect required/);
  });
  it('pages the report and sends the token as a header, not in the URL', async () => {
    let page = 0;
    const f = stubFetch(() => jsonRes({ code: 0, data: { list: [{ dimensions: { campaign_id: '1', stat_time_day: '2026-11-0' + (++page) }, metrics: { spend: '1', impressions: '1', clicks: '1', conversion: '0' } }], page_info: { total_page: 2 } } }));
    const rows = await fetchTiktokDaily('secret-token', '9', '2026-11-01', '2026-11-26');
    expect(rows).toHaveLength(2);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).not.toContain('secret-token');
    expect((init!.headers as Record<string, string>)['Access-Token']).toBe('secret-token');
  });
  it('exchanges the auth code', async () => {
    const f = stubFetch(() => jsonRes({ code: 0, data: { access_token: 'at', advertiser_ids: [1, 2] } }));
    expect(await exchangeTiktokCode('ac')).toEqual({ access_token: 'at', advertiser_ids: ['1', '2'] });
    expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toMatchObject({ auth_code: 'ac', app_id: 'app' });
  });
});

describe('importFromPlatform', () => {
  it('routes to the right adapter and returns read-only campaigns', async () => {
    stubFetch((url) => url.includes('/campaign/get/') ? jsonRes({ code: 0, data: { list: [{ campaign_id: 1, campaign_name: 'T', operation_status: 'ENABLE' }], page_info: { total_page: 1 } } })
      : jsonRes({ code: 0, data: { list: [], page_info: { total_page: 1 } } }));
    const out = await importFromPlatform('tiktok_ads', 'tok', { external_account_id: '9', login_customer_id: null }, '2026-11-01', '2026-11-26');
    expect(out.campaigns[0]).toMatchObject({ external_id: '1', budget_editable: false });
    expect(out.daily).toEqual([]);
  });
});
