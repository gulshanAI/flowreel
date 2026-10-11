import { describe, expect, it } from 'vitest';
import { exportProblem } from './support';

describe('exportProblem', () => {
  it('asks for a secure (https) address when the page is plain http', () => {
    expect(exportProblem({ secure: false, encoder: false })).toContain('https://');
  });

  it('asks for another browser when the page is secure but cannot encode H.264', () => {
    expect(exportProblem({ secure: true, encoder: false })).toContain('Chrome, Edge or Safari');
  });

  it('has no problem when the page is secure and can encode', () => {
    expect(exportProblem({ secure: true, encoder: true })).toBeUndefined();
  });
});
