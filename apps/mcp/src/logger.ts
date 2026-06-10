type LogLevel = 'info' | 'warn' | 'error';

type LogFields = Record<string, unknown>;

const sensitiveKeyPattern = /(token|authorization|secret|key|image|bytes|body|password)/i;

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitize);
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as LogFields).map(([key, nested]) => [
      key,
      sensitiveKeyPattern.test(key) ? '<redacted>' : sanitize(nested)
    ])
  );
}

export function logEvent(level: LogLevel, event: string, fields: LogFields = {}) {
  const safeFields = sanitize(fields) as LogFields;
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: 'mcp',
    event,
    ...safeFields
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function logError(event: string, error: unknown, fields: LogFields = {}) {
  logEvent('error', event, {
    ...fields,
    error: error instanceof Error ? error.message : String(error)
  });
}
