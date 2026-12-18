import { describe, expect, it } from 'vitest';
import { filledChip, onFillText } from './onFill';

describe('onFill', () => {
  it('maps every solid semantic fill to its on-<family> text token', () => {
    expect(onFillText('bg-accent')).toBe('text-on-accent');
    expect(onFillText('bg-info')).toBe('text-on-info');
    expect(onFillText('bg-success')).toBe('text-on-success');
    expect(onFillText('bg-warning')).toBe('text-on-warning');
    expect(onFillText('bg-danger')).toBe('text-on-danger');
    expect(onFillText('bg-cta')).toBe('text-on-cta');
    expect(onFillText('bg-static-black')).toBe('text-static-white');
  });
  it('never uses text-white and never guesses for unknown fills', () => {
    expect(onFillText('bg-something-else')).toBe('');
    expect(filledChip('bg-something-else')).toBe('bg-something-else');
    for (const f of ['bg-accent', 'bg-info', 'bg-success', 'bg-warning', 'bg-danger', 'bg-cta']) {
      expect(filledChip(f)).not.toContain('text-white');
    }
  });
  it('joins fill + text', () => {
    expect(filledChip('bg-warning')).toBe('bg-warning text-on-warning');
    expect(filledChip(' bg-danger ')).toBe('bg-danger text-on-danger');
  });
});
