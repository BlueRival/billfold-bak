// Prints whether to run the failed jobs of a workflow run again: "rerun: <why>" or
// "stop: <why>". JOBS is a JSON list of the jobs that failed or were cancelled, each with its
// name and the messages of its annotations. ATTEMPT is the number of the attempt that ended.

import { z } from 'zod';
import { rerunDecision } from './rerun-rules.mts';

const MAX_TEXT = 1000;
const MAX_JOBS = 256;
const MAX_ANNOTATIONS = 50;
const MAX_INPUT = 1_000_000;

const environmentSchema = z.object({
  JOBS: z.string().max(MAX_INPUT),
  ATTEMPT: z.coerce.number().int().min(1),
});

const jobsSchema = z
  .array(
    z.object({
      name: z.string().max(MAX_TEXT),
      annotations: z.array(z.string().max(MAX_TEXT)).max(MAX_ANNOTATIONS),
    }),
  )
  .max(MAX_JOBS);

try {
  // Only these variables, read by name: the rest of the environment may hold secrets.
  const input = environmentSchema.parse({
    JOBS: process.env['JOBS'],
    ATTEMPT: process.env['ATTEMPT'],
  });
  const jobs = jobsSchema.parse(JSON.parse(input.JOBS));
  const decision = rerunDecision(jobs, input.ATTEMPT);
  console.log(`${decision.rerun ? 'rerun' : 'stop'}: ${decision.reason}`);
} catch (caught) {
  if (!(caught instanceof Error)) {
    throw caught;
  }
  console.error(caught.message);
  process.exitCode = 1;
}
