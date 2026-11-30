async function ch14Execution(page) {
  const base = page.__ch14Base || 'http://127.0.0.1:54500';
  const evidence = page.__ch14EvidenceDir;
  const fixture = page.__ch14Fixture;
  if (!fixture || !evidence) throw Error('Supply fixture and existing evidence directory.');
  const key = 'test-operator-' + 'O'.repeat(48); // Synthetic configured local fixture only.
  const observations = [];
  const screenshots = [];
  const attempts = [];
  page.__ch14ExecutionObservations = observations;
  const check = (condition, message) => {
    if (!condition) throw Error(message);
    observations.push(message);
  };
  const api = async (method, path, body) =>
    page.evaluate(
      async ({ method, path, body, key }) => {
        const response = await fetch(path, {
          method,
          headers: {
            Authorization: 'Bearer ' + key,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return { status: response.status, body: await response.json() };
      },
      { method, path, body, key },
    );
  await page.unroute('**/api/workflow-runs');
  await page.unroute('**/api/workflow-runs/*');
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(base + '/workspace-access');
  await page.evaluate(() => localStorage.clear());
  for (const persona of fixture.personas)
    check(
      (await api('PUT', '/api/personas/' + persona.id, persona)).status === 200,
      'Saved fixture persona ' + persona.id,
    );
  const saved = await api(
    'PUT',
    '/api/workflows/' + fixture.workflow.draft.id,
    fixture.workflow.draft,
  );
  check(saved.status === 200, 'Saved fixture workflow');
  for (let i = 0; i < 3; i++) {
    await page.getByLabel('Workspace credential', { exact: true }).fill(key);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    if (!(await page.getByRole('button', { name: 'Verify access', exact: true }).isDisabled()))
      break;
  }
  await page.getByRole('button', { name: 'Verify access', exact: true }).click();
  await page.getByText('Library loaded.', { exact: true }).waitFor();
  await page.locator('[data-workflow-id="product-plan"]').click();
  const idea = page.locator('#run-idea');
  const run = page.getByRole('button', { name: 'Run Saved Workflow', exact: true });
  const capture = async (name) => {
    if (name === 'flowdesk-execution-limit.png') {
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: evidence + '/' + name,
        clip: { x: 0, y: 0, width: 1600, height: 400 },
      });
    } else {
      await page
        .locator('section[aria-labelledby="inspector-heading"]')
        .screenshot({ path: evidence + '/' + name });
    }
    screenshots.push(name);
  };
  await idea.fill('😀'.repeat(4001));
  await run.click();
  await page
    .getByText('Execution permits at most 4000 Unicode code points in the idea.', { exact: true })
    .waitFor();
  check(await run.isEnabled(), 'Admission rejection leaves a deliberate new run available.');
  await capture('flowdesk-execution-limit.png');
  let originalReceipt;
  let originalRequest;
  await page.route(
    '**/api/workflow-runs',
    async (route) => {
      originalRequest = route.request().postDataJSON();
      attempts.push(originalRequest);
      const response = await route.fetch();
      check(
        response.status() === 201,
        'Original POST persisted a terminal receipt before injected response loss.',
      );
      originalReceipt = await response.json();
      await route.abort('connectionfailed');
    },
    { times: 1 },
  );
  await idea.fill(fixture.idea);
  await run.click();
  await page.getByRole('button', { name: 'Recover submission', exact: true }).waitFor();
  check(await run.isDisabled(), 'Uncertain submission blocks replacement Run.');
  check(attempts.length === 1, 'Response loss creates no automatic POST.');
  await capture('flowdesk-submission-uncertain.png');
  await idea.fill('This edited text must not replace the frozen request');
  let recoveredReceipt;
  let recoveredStatus;
  await page.route(
    '**/api/workflow-runs',
    async (route) => {
      const request = route.request().postDataJSON();
      attempts.push(request);
      const response = await route.fetch();
      recoveredStatus = response.status();
      recoveredReceipt = await response.json();
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Recover submission', exact: true }).click();
  await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
  check(
    JSON.stringify(attempts[0]) === JSON.stringify(attempts[1]),
    'Explicit recovery reuses exactly the original UUID and normalized payload despite edited input.',
  );
  check(
    recoveredStatus === 200 && JSON.stringify(recoveredReceipt) === JSON.stringify(originalReceipt),
    'Recovery receives HTTP 200 and the original receipt.',
  );
  const stored = await api('GET', '/api/workflow-runs/' + originalReceipt.runId);
  check(
    stored.body.submission.submissionId === originalRequest.submissionId &&
      stored.body.snapshot.idea === fixture.idea,
    'GET retains original binding and captured idea.',
  );
  await capture('flowdesk-submission-recovered.png');
  await idea.fill('Controlled CPU-bound worker');
  const start = Date.now();
  await run.click();
  await page.getByText('Recorded run loaded: failed.', { exact: true }).waitFor();
  await page
    .getByText('execution-timeout: The execution exceeded its 5000 ms deadline.', { exact: true })
    .waitFor();
  check(
    Date.now() - start >= 4900,
    'Controlled CPU-bound worker produces a real server deadline outcome.',
  );
  await capture('flowdesk-execution-timeout.png');
  // Explicit GET retries have their own budget and never issue POST.
  await page.route('**/api/workflow-runs/*', (route) => route.abort('connectionfailed'));
  await page.getByRole('button', { name: 'Load Run', exact: true }).click();
  await page.getByRole('button', { name: 'Retry result', exact: true }).waitFor();
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Retry result', exact: true }).click();
    await page
      .getByText('The run could not be retrieved. Its execution status is unknown.', {
        exact: true,
      })
      .waitFor();
  }
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('button')).some(
      (b) => b.textContent.trim() === 'Retry result' && b.disabled,
    ),
  );
  check(
    await page.getByRole('button', { name: 'Retry result', exact: true }).isDisabled(),
    'Third GET failure exhausts result retry budget.',
  );
  await page.unroute('**/api/workflow-runs/*');
  // Two unsuccessful POST attempts exhaust recovery; no replacement identity is allocated.
  const lost = [];
  await page.route('**/api/workflow-runs', (route) => {
    lost.push(route.request().postDataJSON());
    return route.abort('connectionfailed');
  });
  await idea.fill(fixture.idea);
  await run.click();
  await page.getByRole('button', { name: 'Recover submission', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Recover submission', exact: true }).click();
  await page
    .getByText(
      'Submission recovery budget exhausted. A run may exist. No replacement was submitted.',
      { exact: true },
    )
    .waitFor();
  check(
    lost.length === 2 && JSON.stringify(lost[0]) === JSON.stringify(lost[1]),
    'Two uncertain POST attempts exhaust budget under the same identity.',
  );
  check(
    await page.getByRole('button', { name: 'Recover submission', exact: true }).isDisabled(),
    'Exhausted recovery cannot dispatch a third POST.',
  );
  await page.unroute('**/api/workflow-runs');
  const scans = [];
  if (page.__ch14AxePath) {
    await page.addScriptTag({ path: page.__ch14AxePath });
    const report = await page.evaluate(async () => {
      const r = await window.axe.run(document.querySelector('main'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      });
      return {
        violations: r.violations,
        incomplete: r.incomplete.map((x) => ({ id: x.id, nodes: x.nodes.length })),
      };
    });
    scans.push(report);
    check(
      report.violations.length === 0,
      'Scoped axe scan has no reported violations in exhausted-recovery state.',
    );
  }
  return {
    observations,
    screenshots,
    scans,
    originalRunId: originalReceipt.runId,
    recoveredStatus,
    postAttempts: attempts.length,
    controlledFaults: [
      'post-response-aborted-after-201',
      'CPU-bound test worker via bootstrap executor seam',
      'GET connection abort',
      'POST connection abort before API',
    ],
  };
}
