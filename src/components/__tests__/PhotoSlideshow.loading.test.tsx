// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import PhotoSlideshow from '../PhotoSlideshow';

afterEach(() => {
  vi.useRealTimers();
});

describe('PhotoSlideshow resource loading', () => {
  it('requests only the current photo until it loads, then prepares one next photo', () => {
    const { container } = render(<PhotoSlideshow />);
    const images = () => Array.from(container.querySelectorAll('img'));

    expect(images().map(img => img.getAttribute('src'))).toEqual(['/photos/photo1-fallback.jpg']);
    expect(images()[0].getAttribute('fetchpriority')).toBe('high');
    fireEvent.load(images()[0]);
    expect(images().map(img => img.getAttribute('src'))).toEqual([
      '/photos/photo1-fallback.jpg',
      '/photos/photo2-fallback.jpg',
    ]);
    expect(images()[1].getAttribute('fetchpriority')).toBe('low');
  });

  it('waits for the next photo to load before fading and skips failed photos', () => {
    vi.useFakeTimers();
    const { container } = render(<PhotoSlideshow />);
    const images = () => Array.from(container.querySelectorAll('img'));

    fireEvent.load(images()[0]);
    act(() => vi.advanceTimersByTime(6000));
    expect(images()[0].style.opacity).toBe('1');
    fireEvent.error(images()[1]);
    expect(images().map(img => img.getAttribute('src'))).toEqual([
      '/photos/photo1-fallback.jpg',
      '/photos/photo3-fallback.jpg',
    ]);
    fireEvent.load(images()[1]);
    act(() => vi.advanceTimersByTime(5500));
    expect(images()[0].style.opacity).toBe('0');
    expect(images()[1].style.opacity).toBe('1');
  });
});