import { can, scopeAllows, type ERPRecord, type User } from "./config";
import type { ApprovalPolicy } from "./operations-config";
import { AppError } from "./auth";
import { currentApprovalStep, type ApprovalPlan } from "./approval-shared";
export function buildApprovalPlan(
  record: ERPRecord,
  policies: ApprovalPolicy[],
  users: User[],
  allowSelf = false,
): ApprovalPlan | null {
  const amount = Number(record.data.amount || record.data.total || 0);
  const policy = policies
    .filter(
      (p) =>
        p.active &&
        p.module === record.module &&
        (!p.siteId || p.siteId === record.siteId) &&
        (!p.category || p.category === record.data.category) &&
        amount >= p.minAmount &&
        (p.maxAmount === null || amount <= p.maxAmount),
    )
    .sort(
      (a, b) =>
        Number(!!b.siteId) +
          Number(!!b.category) -
          (Number(!!a.siteId) + Number(!!a.category)) ||
        b.minAmount - a.minAmount,
    )[0];
  if (!policy) return null;
  const steps = policy.steps.map((step) => ({
    ...step,
    reviewers: users
      .filter(
        (u) =>
          u.active &&
          can(u, record.module, "approve") &&
          scopeAllows(u, record.siteId) &&
          (allowSelf || u.id !== record.createdBy) &&
          (step.users.includes(u.id) || step.roles.includes(u.role)),
      )
      .map((u) => u.id),
  }));
  if (steps.some((s) => s.reviewers.length === 0))
    throw new AppError(
      "An approval step has no eligible reviewer. Ask an administrator to update the route.",
    );
  const pools = steps.flatMap((s) => s.reviewers);
  if (new Set(pools).size !== pools.length)
    throw new AppError(
      "Approval steps must use distinct reviewer pools. Update overlapping role or member assignments before submitting.",
    );
  return {
    policyId: policy.id,
    name: policy.name,
    steps: steps.map(({ id, name, mode, reviewers }) => ({
      id,
      name,
      mode,
      reviewers,
    })),
    decisions: [],
  };
}
export function applyApproval(user: User, record: ERPRecord, comment: string) {
  const plan = structuredClone(
    record.data.approvalPlan,
  ) as unknown as ApprovalPlan;
  const step = currentApprovalStep(plan);
  if (!step || !step.reviewers.includes(user.id))
    throw new AppError(
      "This record is awaiting a different reviewer or approval step.",
      403,
    );
  if (plan.decisions.some((d) => d.userId === user.id))
    throw new AppError(
      "A different person must review the next approval step.",
      403,
    );
  plan.decisions.push({
    userId: user.id,
    stepId: step.id,
    at: new Date().toISOString(),
    comment,
  });
  return { plan, complete: !currentApprovalStep(plan) };
}
