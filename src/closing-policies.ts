import { DomainError } from './errors.js';

export const PASSING_SCORE = 70;

// Strategy: the criterion that decides whether a project must close after
// a new score. Every policy gets the same input (the project's scores) and
// answers the same question, so they are interchangeable.
export interface ClosingPolicy {
  readonly name: string;
  readonly description: string;
  shouldClose(scores: readonly number[]): boolean;
}

// The CP1 rule, unchanged: close when 50 % or more of the scores are below 70.
export class FailingRatioPolicy implements ClosingPolicy {
  readonly name = 'failing-ratio';
  readonly description = 'closes when 50 % or more of the scores are below 70';
  private static readonly MAX_FAILING_RATIO = 0.5;

  shouldClose(scores: readonly number[]): boolean {
    if (scores.length === 0) return false;
    const failing = scores.filter((s) => s < PASSING_SCORE).length;
    return failing / scores.length >= FailingRatioPolicy.MAX_FAILING_RATIO;
  }
}

// Alternative: look at the group as a whole. A single very low score can
// close the project even if most students passed, and two borderline
// failures do not close it if the rest of the group pulls the average up.
export class LowAveragePolicy implements ClosingPolicy {
  readonly name = 'low-average';
  readonly description = 'closes when the average score is below 70';

  shouldClose(scores: readonly number[]): boolean {
    if (scores.length === 0) return false;
    const average = scores.reduce((acc, s) => acc + s, 0) / scores.length;
    return average < PASSING_SCORE;
  }
}

export interface PolicyInfo {
  name: string;
  description: string;
}

// Context: holds the active policy and is what the service asks. Callers
// pick a policy by name and never see the concrete algorithm. Switching it
// only affects scores recorded afterwards; a closed project stays closed.
export class ClosingRule {
  private policy: ClosingPolicy;

  constructor(private readonly policies: readonly ClosingPolicy[]) {
    const [first] = policies;
    if (!first) throw new Error('ClosingRule needs at least one policy');
    this.policy = first;
  }

  get current(): PolicyInfo {
    return info(this.policy);
  }

  use(name: string): PolicyInfo {
    const policy = this.policies.find((p) => p.name === name);
    if (!policy) {
      const names = this.policies.map((p) => p.name).join(', ');
      throw new DomainError(`policy must be one of: ${names}`);
    }
    this.policy = policy;
    return this.current;
  }

  useDefault(): PolicyInfo {
    return this.use(this.policies[0]!.name);
  }

  available(): PolicyInfo[] {
    return this.policies.map(info);
  }

  shouldClose(scores: readonly number[]): boolean {
    return this.policy.shouldClose(scores);
  }
}

function info(policy: ClosingPolicy): PolicyInfo {
  return { name: policy.name, description: policy.description };
}

// The rule the whole app uses. The first policy is the default (the CP1 rule).
export const closingRule = new ClosingRule([new FailingRatioPolicy(), new LowAveragePolicy()]);
