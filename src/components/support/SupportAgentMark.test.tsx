import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { SupportAgentMark, SupportAvatar } from './SupportAgentMark';

const glyph = (c: HTMLElement) => c.querySelector('.vk-agent-glyph') as HTMLElement;

describe('SupportAgentMark', () => {
  it('is hidden from assistive technology', () => {
    const { container } = render(<SupportAgentMark />);
    expect(glyph(container).getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the bubble when closed and the chevron when open', () => {
    const { container, rerender } = render(<SupportAgentMark />);
    const [bubble, chevron] = Array.from(container.querySelectorAll('svg'));
    expect(bubble.getAttribute('class')).toContain('opacity-100');
    expect(chevron.getAttribute('class')).toContain('opacity-0');
    rerender(<SupportAgentMark open />);
    expect(bubble.getAttribute('class')).toContain('opacity-0');
    expect(chevron.getAttribute('class')).toContain('opacity-100');
  });

  it('adds three dots only while working', () => {
    const { container, rerender } = render(<SupportAgentMark />);
    expect(container.querySelectorAll('circle')).toHaveLength(0);
    rerender(<SupportAgentMark state="thinking" />);
    expect(container.querySelectorAll('circle')).toHaveLength(3);
    rerender(<SupportAgentMark state="healing" />);
    expect(container.querySelectorAll('circle')).toHaveLength(3);
  });
  it('cuts the spark out of the bubble at rest and drops it while working', () => {
    const { container, rerender } = render(<SupportAgentMark />);
    const subpaths = () => container.querySelector('path[fill-rule="evenodd"]')?.getAttribute('d')?.match(/M/g);
    expect(subpaths()).toHaveLength(2);
    rerender(<SupportAgentMark state="thinking" />);
    expect(subpaths()).toHaveLength(1);
  });
  it('renders both avatar sizes', () => {
    const { container } = render(<><SupportAvatar /><SupportAvatar size="md" /></>);
    expect(container.querySelector('.vk-agent-avatar-sm')).not.toBeNull();
    expect(container.querySelector('.vk-agent-avatar-md')).not.toBeNull();
  });
});
