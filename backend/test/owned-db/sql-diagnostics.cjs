// Retain static SQL signals, never SQL, row details, parameters or PG messages.
function sqlDiagnostics(error) {
  const result = { rawOutputSuppressed: true };
  if (/^[0-9A-Z]{5}$/.test(error?.code ?? '')) result.sqlstate = error.code;
  if (/^w02_[a-z0-9_]{1,100}$/.test(error?.constraint ?? '')) result.constraint = error.constraint;
  if (/^W02_[A-Z0-9_]{1,100}$/.test(error?.message ?? '')) result.signal = error.message;
  const location = /function (?:public\.)?(w02_[a-z0-9_]+)\(\) line ([0-9]+)/.exec(error?.where ?? '');
  if (location) result.location = { function: location[1], line: Number(location[2]) };
  if (/^[0-9]{1,8}$/.test(error?.position ?? '')) result.position = Number(error.position);
  return result;
}
module.exports = { sqlDiagnostics };
