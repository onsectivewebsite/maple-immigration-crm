import { RequirementStatus } from '@prisma/client';

/** A checklist item is satisfied once the document is in and (optionally) approved. */
export const SATISFIED_REQUIREMENT_STATUSES: RequirementStatus[] = [
  RequirementStatus.RECEIVED,
  RequirementStatus.APPROVED,
];

export const isRequirementSatisfied = (status: RequirementStatus): boolean =>
  SATISFIED_REQUIREMENT_STATUSES.includes(status);
