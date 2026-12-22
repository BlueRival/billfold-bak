// Prints what the head of a pull request means for the release queue after it pushed: "wait",
// "pushed" or "moved" (queue-head-rules.mts). READ is the head GitHub gives now, PUSHED the
// commit the queue pushed, SEEN "true" once GitHub gave PUSHED as the head, READS how many
// reads came before this one, and LIMIT how many reads may wait.

import { z } from 'zod';
import { parseWith } from './parse.mts';
import { queueHead } from './queue-head-rules.mts';

// A commit id: 40 hex characters with SHA-1, 64 with SHA-256, which this repository uses.
const commit = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);
const count = z
  .string()
  .regex(/^\d{1,4}$/u)
  .transform(Number);

const environmentSchema = z.object({
  READ: commit,
  PUSHED: commit,
  SEEN: z.enum(['true', 'false']),
  READS: count,
  LIMIT: count,
});

try {
  const input = parseWith(
    environmentSchema,
    // Only these variables, read by name: the rest of the environment may hold secrets.
    {
      READ: process.env['READ'],
      PUSHED: process.env['PUSHED'],
      SEEN: process.env['SEEN'],
      READS: process.env['READS'],
      LIMIT: process.env['LIMIT'],
    },
    'READ, PUSHED, SEEN, READS or LIMIT is not valid',
  );
  console.log(
    queueHead({
      read: input.READ,
      pushed: input.PUSHED,
      seen: input.SEEN === 'true',
      reads: input.READS,
      limit: input.LIMIT,
    }),
  );
} catch (caught) {
  if (!(caught instanceof Error)) {
    throw caught;
  }
  console.error(caught.message);
  process.exitCode = 1;
}
