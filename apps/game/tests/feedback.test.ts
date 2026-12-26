import { describe, expect, it } from 'vitest';
import { FEEDBACK_MAIL, feedbackLink, technicalDetails } from '../src/app/feedback.ts';

const parts = (link: string | null) => {
  const url = new URL(link ?? '');
  return { to: url.pathname, subject: url.searchParams.get('subject'), body: url.searchParams.get('body') };
};

describe('feedback', () => {
  it('puts the text into a mail as it was written', () => {
    const text = 'Bees & birds?\nA 100% "good" idea + more #garden =)\u00e4';
    expect(parts(feedbackLink('idea', `${text}\n`, null))).toEqual({
      to: FEEDBACK_MAIL,
      subject: 'An idea for profile.garden',
      body: text.replace('\n', '\r\n'),
    });
    // a plus sign means a space to some programs and itself to others
    expect(feedbackLink('idea', 'a b+c', null)).toContain('a%20b%2Bc');
  });

  it('adds the technical details below the text', () => {
    const details = technicalDetails(
      { quality: 'low', viewDistance: 400 },
      { backend: 'WebGL2', map: '2026-12', browser: 'Test/1.0' },
    );
    expect(details).toBe('WebGL2, low quality, view 400 m, map 2026-12, Test/1.0');
    expect(parts(feedbackLink('problem', 'It broke', details)).body).toBe(`It broke\r\n\r\n${details}`);
  });

  it('gives no link when it gets too long for mail programs, counted as it is encoded', () => {
    expect(feedbackLink('other', 'a'.repeat(1800), null)).not.toBeNull();
    expect(feedbackLink('other', 'a'.repeat(2000), null)).toBeNull();
    expect(feedbackLink('other', '\u{1F33B}'.repeat(170), null)).toBeNull();
  });
});
