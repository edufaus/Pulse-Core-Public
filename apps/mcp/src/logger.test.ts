import { describe, expect, test } from 'bun:test';
import { logEvent } from './logger';

describe('mcp logger', () => {
  test('emits structured JSON and redacts sensitive fields', () => {
    const lines: string[] = [];
    const original = console.warn;
    console.warn = (line?: unknown) => {
      lines.push(String(line));
    };

    try {
      logEvent('warn', 'test_event', {
        ticket: 'not-secret',
        writeToken: 'secret-token',
        contentBytes: 100
      });
    } finally {
      console.warn = original;
    }

    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(entry.service).toBe('mcp');
    expect(entry.event).toBe('test_event');
    expect(entry.ticket).toBe('not-secret');
    expect(entry.writeToken).toBe('<redacted>');
    expect(entry.contentBytes).toBe('<redacted>');
  });
});
