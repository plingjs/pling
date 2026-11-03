import { createHash } from "node:crypto";
import { APPLICATION_ID, DEFAULT_APPROVERS, INDUSTRIES } from "../src/data/application";

export const FIXTURE = {
  applicationId: APPLICATION_ID,
  industries: INDUSTRIES.map((item) => ({ id: item.id, name: item.name, code: item.code })),
  approvers: DEFAULT_APPROVERS.map((item) => ({ id: item.id, name: item.name, role: item.role })),
  steps: ["企业信息", "联系人", "材料与审批链"] as const,
} as const;

export const FIXTURE_HASH = createHash("sha256")
  .update(JSON.stringify(FIXTURE))
  .digest("hex")
  .slice(0, 12);
