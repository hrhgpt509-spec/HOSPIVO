import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { MobileTopBar } from './MobileTopBar';

describe('MobileTopBar navigation depth rules', () => {
  it('renders ONLY a single Back (arrow_back) button and no Home button for depth-1 screens', () => {
    const onBack = vi.fn();
    const html = renderToString(
      React.createElement(MobileTopBar, {
        title: 'Owner Menu',
        onBack,
      })
    );

    expect(html).toContain('arrow_back');
    expect(html).not.toContain('>home<');
    expect(html).not.toContain('aria-label="Home"');
  });

  it('renders BOTH Back (arrow_back) and Home (home) buttons for depth-2+ screens', () => {
    const onBack = vi.fn();
    const onHome = vi.fn();
    const html = renderToString(
      React.createElement(MobileTopBar, {
        title: 'Shelf Stickers',
        onBack,
        onHome,
        backLabel: 'Back',
        homeLabel: 'Home',
      })
    );

    expect(html).toContain('arrow_back');
    expect(html).toContain('>home<');
    expect(html).toContain('aria-label="Back"');
    expect(html).toContain('aria-label="Home"');
  });
});
