import fixtures from '../../../../fixtures/ch12-persistence.json';
import { persistedPersonaSchema, workflowLibrarySchema } from './workflow-library.schema';
import { persistedDraftSchema, savedWorkflowSchema } from './saved-workflow.schema';

describe('persistence contracts shared with the backend', () => {
  for (const [index, fixture] of fixtures.personas.entries()) {
    it(`checks persona fixture ${index}`, () =>
      expect(persistedPersonaSchema.safeParse(fixture.value).success).toBe(fixture.valid));
  }
  for (const [index, fixture] of fixtures.drafts.entries()) {
    it(`checks draft fixture ${index}`, () =>
      expect(persistedDraftSchema.safeParse(fixture.value).success).toBe(fixture.valid));
  }
  it('rejects nonfinite temperature', () => {
    const persona = structuredClone(fixtures.personas[0].value);
    persona.modelProfile.temperature = Infinity;
    expect(persistedPersonaSchema.safeParse(persona).success).toBe(false);
  });
  it('rejects duplicate library IDs and empty revisions', () => {
    const persona = fixtures.personas[0].value;
    expect(
      workflowLibrarySchema.safeParse({ personas: [persona, persona], workflows: [] }).success,
    ).toBe(false);
    expect(
      savedWorkflowSchema.safeParse({ draft: fixtures.drafts[0].value, revision: ' ' }).success,
    ).toBe(false);
    const workflow = { draft: fixtures.drafts[0].value, revision: 'r1' };
    expect(
      workflowLibrarySchema.safeParse({ personas: [], workflows: [workflow, workflow] }).success,
    ).toBe(false);
  });
});
