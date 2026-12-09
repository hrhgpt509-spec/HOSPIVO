import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { ChangePermissionPinModal } from './ChangePermissionPinModal';

describe('ChangePermissionPinModal Owner PIN input', () => {
  it('renders numeric Owner PIN input in auto-generate mode with autoComplete off', () => {
    const html = renderToString(
      React.createElement(ChangePermissionPinModal, {
        isOpen: true,
        mode: 'auto',
        onClose: vi.fn(),
        onSuccess: vi.fn(),
      })
    );

    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('pattern="[0-9]*"');
    expect(html).toContain('autoComplete="off"');
    expect(html).toContain('Auto-Generate New Approval PIN');
  });
});
