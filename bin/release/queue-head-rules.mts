// What the release queue makes of the head of a pull request it just pushed to. GitHub can give
// the head from before the push for a short time after it, so until GitHub first gives the
// pushed commit, another head means "not yet", for a bounded number of reads. Once GitHub gave
// the pushed commit, any other head is a push by somebody else, which needs a new approval. A
// push by somebody else before the queue's own push already fails the queue's lease.

/** What the queue knows when it reads the head. */
export interface HeadRead {
  /** The head GitHub gives now. */
  readonly read: string;
  /** The commit the queue pushed. */
  readonly pushed: string;
  /** Whether GitHub gave the pushed commit as the head at an earlier read. */
  readonly seen: boolean;
  /** How many reads came before this one. */
  readonly reads: number;
  /** How many reads may wait for GitHub to give the pushed commit. */
  readonly limit: number;
}

/** wait: GitHub does not give the push yet. pushed: it does. moved: somebody else pushed. */
export type QueueHead = 'wait' | 'pushed' | 'moved';

/** What the head GitHub gives now means for the queue. */
export function queueHead(head: HeadRead): QueueHead {
  if (head.read === head.pushed) {
    return 'pushed';
  }
  if (!head.seen && head.reads < head.limit) {
    return 'wait';
  }
  return 'moved';
}
