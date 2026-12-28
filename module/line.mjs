// Runs jobs one at a time on the GM's computer, so changes to the conflict and its chat cards can't overwrite each other.
let line = Promise.resolve();

/** Wait for the jobs already in line, then run this one. A job must not call inLine itself, or it would wait forever. */
export function inLine(job) {
  const result = line.then(job);
  line = result.catch(() => {});
  return result;
}
