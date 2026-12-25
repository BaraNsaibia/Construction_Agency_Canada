import { execFileSync } from 'node:child_process';

/** Starts the API, worker, mailbox and an empty database in containers, used by these tests only. */
export default function setup() {
  const compose = (...args: string[]) => execFileSync('docker', ['compose', '-f', '../compose.test.yaml', '--profile', 'e2e', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  // With its volumes, so that files of an earlier run are gone too.
  compose('down', '-v');
  compose('up', '-d', '--build', '--wait', 'api', 'worker', 'mail');
}
