import { workflowPayloadsSchema } from './workflow-payloads.schema';

const payloads = workflowPayloadsSchema.parse({
  idea: 'Prepare a release plan.',
  plan: { steps: ['Check requirements', 'Prepare release notes'] },
  review: {
    approved: true,
    feedback: 'The plan is ready for this example.',
    plan: { steps: ['Check requirements', 'Prepare release notes'] },
  },
});

export const workflowDemo = {
  title: 'Demo: product-plan-v1',
  notice: 'Fixed example data. Not a run of your current draft. No model was called.',
  steps: [
    {
      id: 'input',
      label: 'Input',
      status: 'completed',
      input: '',
      output: JSON.stringify(payloads.idea),
    },
    {
      id: 'analyst',
      label: 'Analyst',
      status: 'completed',
      input: JSON.stringify(payloads.idea),
      output: JSON.stringify(payloads.plan),
    },
    {
      id: 'reviewer',
      label: 'Reviewer',
      status: 'completed',
      input: JSON.stringify(payloads.plan),
      output: JSON.stringify(payloads.review),
    },
    {
      id: 'condition',
      label: 'Condition',
      status: 'completed',
      input: JSON.stringify(payloads.review),
      output: 'approved branch; forwards the review unchanged',
    },
    {
      id: 'approved',
      label: 'Approved review',
      status: 'completed',
      input: JSON.stringify(payloads.review),
      output: JSON.stringify(payloads.review),
    },
    {
      id: 'revision',
      label: 'Revision feedback',
      status: 'skipped',
      input: '(branch not selected)',
      output: '(no result)',
    },
  ],
};
