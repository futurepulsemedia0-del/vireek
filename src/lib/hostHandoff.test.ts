import { beforeEach, describe, expect, it } from 'vitest';
import { APEX_HOLD_COOKIE, hasApexHold } from './hosts';
import { MOVE_ANYWAY_KEY, apexAuthReturnPath, countPendingChanges, countStorageQueues, setApexHold, syncApexHold } from './hostHandoff';

beforeEach(() => {
  localStorage.clear();
  setApexHold(false);
});

describe('countStorageQueues', () => {
  it('counts every unsent localStorage queue and nothing else', () => {
    localStorage.setItem('vireek.timeclock.queue.v1:u1', JSON.stringify({ pending: [1, 2], rejected: [3] }));
    localStorage.setItem('vk:truck-stock:v1:u1:queue', JSON.stringify([1]));
    localStorage.setItem('vireek.safety.queue.v1', JSON.stringify([{ kind: 'duress' }]));
    localStorage.setItem('vk:truck-stock:v1:u1:snapshot', JSON.stringify([1, 2, 3]));
    localStorage.setItem('vireek-theme', 'dark');
    expect(countStorageQueues(localStorage)).toBe(5);
  });
  it('treats a corrupt queue as empty', () => {
    localStorage.setItem('vireek.safety.queue.v1', '{');
    expect(countStorageQueues(localStorage)).toBe(0);
  });
});

describe('hold cookie', () => {
  it('follows the queues and respects an explicit "move anyway"', async () => {
    localStorage.setItem('vireek.safety.queue.v1', JSON.stringify([1]));
    expect(await syncApexHold()).toBe(1);
    expect(hasApexHold(document.cookie)).toBe(true);
    localStorage.setItem(MOVE_ANYWAY_KEY, '1');
    await syncApexHold();
    expect(document.cookie).not.toContain(`${APEX_HOLD_COOKIE}=1`);
  });
  it('reports zero for an empty browser', async () => {
    expect(await countPendingChanges()).toBe(0);
  });
});

describe('apexAuthReturnPath', () => {
  it('keeps sign-in on vireek.com only for interactive public pages', () => {
    expect(apexAuthReturnPath('/login', '/roadmap', null)).toBe('/roadmap');
    expect(apexAuthReturnPath('/mfa', '/talent/me', null)).toBe('/talent/me');
    expect(apexAuthReturnPath('/signup', undefined, '/talent/jobs/a-1')).toBe('/talent/jobs/a-1');
    for (const [path, from] of [['/login', '/dashboard'], ['/login', 'https://evil.com'], ['/dashboard', '/roadmap'], ['/reset-password', '/roadmap']]) {
      expect(apexAuthReturnPath(path, from, null)).toBeNull();
    }
  });
});
