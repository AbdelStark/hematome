// The verdicts of host calls and the errors that a guest gets, by number, from
// docs/spec/03-data-model.md.
export const reasons = {
  0: ['Allowed', 'The policy allows it.'],
  100: ['NetNotGranted', 'The manifest grants no network.'],
  101: ['NetScheme', 'No rule has this scheme.'],
  102: ['NetHost', 'No rule has this host.'],
  103: ['NetPort', 'No rule has this port.'],
  104: ['NetMethod', 'No rule has this method.'],
  105: ['NetPath', 'No rule has this path.'],
  106: ['NetRequestSize', 'The request is too long.'],
  107: ['NetUrl', 'The URL is not in the strict form that hematome takes.'],
  108: ['NetHeader', 'A header is not allowed or not well formed.'],
  200: ['FsNotGranted', 'The manifest grants no files.'],
  201: ['FsPathSyntax', 'The path is not in the strict form that hematome takes.'],
  202: ['FsTraversal', 'The path has a component of two dots.'],
  203: ['FsScope', 'The path is outside of each folder that is granted.'],
  204: ['FsWrite', 'The folder is granted only for reading.'],
  205: ['FsSize', 'The file would get too large.'],
  206: ['FsSymlink', 'There is a symbolic link on the path.'],
  300: ['ClockNotGranted', 'The manifest grants no clock.'],
  400: ['SecretNotGranted', 'The manifest grants no such secret.'],
  401: ['SecretUse', 'The secret is granted for another use.'],
  402: ['SecretBinding', 'The secret is not for this host.'],
  500: ['LeakOutbound', 'The request has a secret in it.'],
  501: ['LeakInbound', 'The reply has a secret in it.'],
}
export const errors = {
  '-1': 'DENIED', '-2': 'INVALID', '-3': 'NOT_FOUND', '-4': 'TOO_LARGE', '-5': 'TIMEOUT', '-6': 'UNREACHABLE', '-7': 'IO', '-8': 'EXISTS', '-9': 'NOT_DIR', '-10': 'IS_DIR',
}
