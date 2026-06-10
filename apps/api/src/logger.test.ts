import { describe, expect, test } from 'bun:test';
import { logEvent } from './logger';

describe('api logger', () => {
  test('emits structured JSON and redacts sensitive fields', () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line?: unknown) => {
      lines.push(String(line));
    };

    try {
      logEvent('info', 'test_event', {
        publicUserId: 'usr_123',
        writeToken: 'secret-token',
        nested: {
          authorization: 'Bearer secret',
          safe: 'visible'
        }
      });
    } finally {
      console.log = original;
    }

    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(entry.service).toBe('api');
    expect(entry.event).toBe('test_event');
    expect(entry.publicUserId).toBe('usr_123');
    expect(entry.writeToken).toBe('<redacted>');
    expect(entry.nested).toEqual({ authorization: '<redacted>', safe: 'visible' });
  });
});
