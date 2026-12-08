import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SignaturePad } from '@/components/signatures/SignaturePad';

vi.mock('@/lib/loadSignatureFonts', () => ({ loadSignatureFonts: vi.fn().mockResolvedValue(undefined) }));

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function fakeContext() {
  return { setTransform: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), clearRect: vi.fn() };
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeContext() as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PNG);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 300, height: 160, left: 0, top: 0, right: 300, bottom: 160, x: 0, y: 0, toJSON: () => ({}) });
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

const canvas = () => screen.getByRole('img');
const ptr = (type: string) => ({ pointerId: 1, pointerType: type, button: 0, clientX: 10, clientY: 10 });

describe('SignaturePad', () => {
  it('does not emit a signature for a tap with no movement', () => {
    const onChange = vi.fn();
    render(<SignaturePad onChange={onChange} />);
    fireEvent.pointerDown(canvas(), ptr('touch'));
    fireEvent.pointerUp(canvas(), ptr('touch'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('emits a drawn PNG with the pointer kind after a stroke', () => {
    const onChange = vi.fn();
    render(<SignaturePad onChange={onChange} />);
    fireEvent.pointerDown(canvas(), ptr('pen'));
    fireEvent.pointerMove(canvas(), { ...ptr('pen'), clientX: 40, clientY: 30 });
    fireEvent.pointerUp(canvas(), ptr('pen'));
    expect(onChange).toHaveBeenCalledWith({ type: 'drawn', data: PNG, pointer: 'pen' });
  });

  it('ignores non-primary mouse buttons', () => {
    const onChange = vi.fn();
    render(<SignaturePad onChange={onChange} />);
    fireEvent.pointerDown(canvas(), { ...ptr('mouse'), button: 2 });
    fireEvent.pointerMove(canvas(), { ...ptr('mouse'), clientX: 40, clientY: 30 });
    fireEvent.pointerUp(canvas(), ptr('mouse'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clearing resets the value to null', () => {
    const onChange = vi.fn();
    render(<SignaturePad onChange={onChange} />);
    fireEvent.pointerDown(canvas(), ptr('mouse'));
    fireEvent.pointerMove(canvas(), { ...ptr('mouse'), clientX: 40, clientY: 30 });
    fireEvent.pointerUp(canvas(), ptr('mouse'));
    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('typed fallback works from the keyboard and reports pointer "keyboard"', () => {
    const onChange = vi.fn();
    render(<SignaturePad onChange={onChange} />);
    const typeTab = screen.getByRole('button', { name: /type/i });
    expect(typeTab).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(typeTab);
    expect(typeTab).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText(/type your full name/i), { target: { value: 'Jane Doe' } });
    expect(onChange).toHaveBeenLastCalledWith({ type: 'typed', data: 'Jane Doe', typedFont: 'dancing-script', pointer: 'keyboard' });
  });

  it('starts clean when returning to Draw (the canvas is re-created)', () => {
    const onChange = vi.fn();
    render(<SignaturePad onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /type/i }));
    fireEvent.click(screen.getByRole('button', { name: /draw/i }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(canvas()).toHaveAttribute('aria-label', expect.stringMatching(/empty/i));
  });
});
