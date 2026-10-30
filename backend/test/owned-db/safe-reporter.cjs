const fs = require('node:fs');
const path = require('node:path');

class SafeReporter {
  onRunComplete(_contexts, result) {
    const tests = result.testResults.flatMap((suite) =>
      suite.testResults.map((entry) => ({
        name: entry.fullName,
        status: entry.status,
        codes: [...new Set(entry.failureMessages.flatMap((message) =>
          message.match(/\bW00_[A-Z_]+\b/g) ?? [],
        ))],
      })),
    );
    const report = {
      kind: 'W00_SECURITY_BASELINE',
      date: new Date().toISOString(),
      node: process.version,
      passed: result.numPassedTests,
      failed: result.numFailedTests,
      skipped: result.numPendingTests,
      startupFailures: result.testResults.filter((suite) => suite.testExecError).length,
      tests,
    };
    const destination = process.env.HARETNA_W00_RESULT_FILE;
    const root = path.resolve(__dirname, '../.artifacts');
    if (!destination || !path.resolve(destination).startsWith(`${root}${path.sep}`)) {
      throw new Error('W00_ARTIFACT_PATH_REFUSED');
    }
    fs.writeFileSync(destination, JSON.stringify(report, null, 2), { mode: 0o600 });
  }
}

module.exports = SafeReporter;
