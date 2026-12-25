import { afterEach, describe, expect, it, vi } from 'vitest';
import { canShare, copyText, shareLink } from '../share';

const data = { title: 'Lượt 1 Sân 1', text: 'Cá Mập - Sao Đỏ', url: 'https://x.test/g/secret-token' };

const sharing = (share: unknown) => vi.stubGlobal('navigator', { share });
const failWith = (name: string) =>
  vi.fn(async () => Promise.reject(new DOMException(`no ${data.url}`, name)));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('share', () => {
  it('is offered only where the browser can', () => {
    sharing(undefined);
    expect(canShare()).toBe(false);
    sharing(async () => {});
    expect(canShare()).toBe(true);
  });

  it('hands the link to the phone', async () => {
    const share = vi.fn(async () => {});
    sharing(share);
    expect(await shareLink(data)).toBe('shared');
    expect(share).toHaveBeenCalledWith(data);
  });

  it('takes a dismissed share sheet for no error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    sharing(failWith('AbortError'));
    expect(await shareLink(data)).toBe('cancelled');
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports a failure without writing the link to the console', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    sharing(failWith('NotAllowedError'));
    expect(await shareLink(data)).toBe('failed');
    expect(warn).toHaveBeenCalledWith('could not share the link', 'NotAllowedError');
    expect(String(warn.mock.calls.flat())).not.toContain('secret-token');
  });

  it('says whether a text was copied', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await copyText(data.url)).toBe(true);
    expect(writeText).toHaveBeenCalledWith(data.url);
    vi.stubGlobal('navigator', {});
    expect(await copyText(data.url)).toBe(false);
  });
});
