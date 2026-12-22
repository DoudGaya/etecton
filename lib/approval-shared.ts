import { can, type Data, type ERPRecord, type User } from "./config";
export interface ApprovalPlan {
  policyId: string;
  name: string;
  steps: {
    id: string;
    name: string;
    mode: "any" | "all";
    reviewers: string[];
  }[];
  decisions: { userId: string; stepId: string; at: string; comment: string }[];
}
export function currentApprovalStep(plan: ApprovalPlan) {
  return plan.steps.find((step) => {
    const decided = plan.decisions
      .filter((d) => d.stepId === step.id)
      .map((d) => d.userId);
    return step.mode === "any"
      ? decided.length === 0
      : step.reviewers.some((id) => !decided.includes(id));
  });
}
export function canReviewNow(user: User, record: ERPRecord) {
  if (record.status !== "Submitted" || !can(user, record.module, "approve"))
    return false;
  const plan = record.data.approvalPlan as unknown as ApprovalPlan | undefined;
  if (!plan) return true;
  const step = currentApprovalStep(plan);
  return (
    !!step?.reviewers.includes(user.id) &&
    !plan.decisions.some((d) => d.userId === user.id)
  );
}
export function approvalSummary(data: Data) {
  const plan = data.approvalPlan as unknown as ApprovalPlan | undefined;
  if (!plan) return "Standard project approval";
  const step = currentApprovalStep(plan);
  return step
    ? `${plan.name} · ${step.name} · ${step.mode === "all" ? "All assigned reviewers" : "One assigned reviewer"}`
    : `${plan.name} · All steps complete`;
}
