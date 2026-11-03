// Child output is untrusted and may contain passwords, URLs or row contents.
// Retain static signals only, never a general-purpose redacted raw transcript.
function prismaDiagnostics(text) {
  const codes = [...new Set(text.match(/\bP\d{4}\b/g) ?? [])];
  const messages = [];
  const known = [
    ['Prisma Migrate has detected that the environment is non-interactive, which is not supported.', /Prisma Migrate has detected that the environment is non-interactive, which is not supported\./],
    ['migrate dev is an interactive command designed to create new migrations and evolve the database in development.', /migrate dev is an interactive command designed to create new migrations and evolve the database in development\./],
    ['The Prisma schema is valid.', /The schema at .+ is valid/],
    ['Prisma schema validation failed.', /(?:Schema validation|schema validation|Error validating)/],
    ['Migration failed to apply cleanly to the shadow database.', /failed to apply cleanly to the shadow database/],
    ['A migration failed to apply.', /A migration failed to apply/],
    ['Prisma configuration failed to load.', /Failed to load config file/],
    ['Database authentication failed.', /Authentication failed/],
    ['Database connection failed.', /Can't reach database server/],
  ];
  for (const [message, pattern] of known) if (pattern.test(text)) messages.push(message);
  const locations = [...text.matchAll(/schema\.prisma:(\d+)(?::(\d+))?/g)].map((match) => ({ line: Number(match[1]), ...(match[2] ? { column: Number(match[2]) } : {}) }));
  return { codes, messages, locations, outputSuppressed: true };
}
module.exports = { prismaDiagnostics };
