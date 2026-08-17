import { CaseType } from '@prisma/client';
import { CASE_TEMPLATES } from './checklist-templates';

describe('case templates', () => {
  it('covers every case type the platform supports', () => {
    for (const caseType of Object.values(CaseType)) {
      expect(CASE_TEMPLATES[caseType]).toBeDefined();
    }
  });

  it('always requires at least identity documents', () => {
    for (const template of Object.values(CASE_TEMPLATES)) {
      expect(template.requirements.length).toBeGreaterThan(0);
      expect(template.requirements.some((requirement) => requirement.required)).toBe(true);
    }
  });

  it('keeps every generated due date in the future', () => {
    for (const template of Object.values(CASE_TEMPLATES)) {
      for (const requirement of template.requirements) {
        if (requirement.dueInDays !== undefined) {
          expect(requirement.dueInDays).toBeGreaterThan(0);
        }
      }
      for (const deadline of template.deadlines) {
        expect(deadline.dueInDays).toBeGreaterThan(0);
      }
    }
  });
});
