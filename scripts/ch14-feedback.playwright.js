async function ch14Feedback(page) {
  const base = page.__ch14Base || 'http://127.0.0.1:54600';
  const fixture = page.__ch14Fixture;
  const evidence = page.__ch14EvidenceDir;
  if (!fixture || !evidence) throw Error('Supply fixture and existing evidence directory.');
  const operator = 'test-operator-' + 'O'.repeat(48),
    reader = 'test-reader-' + 'R'.repeat(48);
  const observations = [],
    responses = [],
    scans = [],
    screenshots = [];
  page.__ch14FeedbackObservations = observations;
  const check = (condition, message) => {
    if (!condition) throw Error(message);
    observations.push(message);
  };
  await page.unroute('**/api/workflow-runs/*');
  await page.unroute('**/api/workflow-library');
  await page.unroute('**/api/workflows/*');
  if (page.__ch14FeedbackRecorder) page.off('response', page.__ch14FeedbackRecorder);
  const recorder = async (response) => {
    const url = new URL(response.url());
    if (url.origin === new URL(base).origin && url.pathname.startsWith('/api/'))
      responses.push({
        method: response.request().method(),
        path: url.pathname,
        status: response.status(),
        cacheControl: await response.headerValue('cache-control'),
      });
  };
  page.__ch14FeedbackRecorder = recorder;
  page.on('response', recorder);
  const api = async (method, path, body, key = operator) =>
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
        return {
          status: response.status,
          cacheControl: response.headers.get('cache-control'),
          body: await response.json(),
        };
      },
      { method, path, body, key },
    );
  const login = async (key) => {
    await page.getByRole('heading', { name: 'Verify workspace access', exact: true }).waitFor();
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
  };
  const feedback = (category) => page.locator('[data-feedback-category="' + category + '"]');
  const waitIdle = () =>
    page.waitForFunction(() =>
      Array.from(document.querySelectorAll('button')).some(
        (b) => b.textContent.trim() === 'Load Run' && !b.disabled,
      ),
    );
  const capture = async (name) => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: evidence + '/' + name,
      clip: { x: 0, y: 0, width: 1600, height: 780 },
    });
    screenshots.push(name);
  };
  const scan = async (state) => {
    if (!page.__ch14AxePath) return;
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
    scans.push({ state, ...report });
    check(report.violations.length === 0, 'Scoped axe scan has zero reported violations: ' + state);
  };
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(base + '/workspace-access');
  await page.evaluate(() => localStorage.clear());
  for (const persona of fixture.personas)
    check(
      (await api('PUT', '/api/personas/' + persona.id, persona)).cacheControl === 'no-store',
      'Saved fixture persona reply is no-store: ' + persona.id,
    );
  const saved = await api('PUT', '/api/workflows/product-plan', fixture.workflow.draft);
  check(
    saved.status === 200 && saved.cacheControl === 'no-store',
    'Workflow confirmation is no-store.',
  );
  await login(operator);
  await page.locator('[data-workflow-id="product-plan"]').click();
  await page.locator('#run-idea').fill(fixture.idea);
  await page.getByRole('button', { name: 'Run Saved Workflow', exact: true }).click();
  await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
  const runId = await page.locator('#run-id').inputValue();
  const beforeRefresh = responses.filter((r) => r.path === '/api/workflow-library').length;
  await api('PUT', '/api/personas/planner', {
    ...fixture.personas[0],
    name: 'Planner updated externally',
  });
  check(
    (await page.getByRole('button', { name: 'Planner', exact: true }).count()) === 1,
    'External save alone does not pretend the current in-memory library is refreshed.',
  );
  await page.getByRole('button', { name: 'Reload Library', exact: true }).click();
  await page.getByRole('button', { name: 'Planner updated externally', exact: true }).waitFor();
  check(
    responses.filter((r) => r.path === '/api/workflow-library').length === beforeRefresh + 1,
    'Explicit library reload performs another network GET and receives changed server data.',
  );
  await page.route('**/api/workflow-library', (route) => route.abort('connectionfailed'), {
    times: 1,
  });
  await page.getByRole('button', { name: 'Reload Library', exact: true }).click();
  await feedback('connection').waitFor();
  check(
    (await page
      .getByRole('button', { name: 'Planner updated externally', exact: true })
      .count()) === 1,
    'Failed refresh retains previously validated same-scope library values.',
  );
  check(
    (await feedback('connection').innerText()).includes('freshness is not confirmed'),
    'Failed refresh explicitly avoids a fresh-data claim.',
  );
  await page.locator('#workflow-name').fill('Applied draft retained after denial');
  await page.locator('#workflow-name').blur();
  await page
    .getByText('Applied edits protected locally. This is not a confirmed server save.', {
      exact: true,
    })
    .waitFor();
  const recoveryBefore = await page.evaluate(() =>
    localStorage.getItem('flowdesk.workflow-draft.v2:test-workspace:local-operator'),
  );
  check(!!recoveryBefore, 'Applied dirty frame has a scoped local recovery record before denial.');
  await page.route(
    '**/api/workflows/product-plan',
    (route) =>
      route.fulfill({
        status: 403,
        headers: { 'Cache-Control': 'no-store' },
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'forbidden',
          message: 'The configured grant cannot perform this write.',
        }),
      }),
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Save Workflow', exact: true }).click();
  await feedback('access').waitFor();
  check(
    (await feedback('access').innerText()).includes('operator access'),
    '403 feedback explains capability instead of treating it as lost access.',
  );
  check(
    (await page.locator('#workflow-name').inputValue()) === 'Applied draft retained after denial',
    'Controlled 403 retains the applied draft name.',
  );
  check(
    (await page.evaluate(() =>
      localStorage.getItem('flowdesk.workflow-draft.v2:test-workspace:local-operator'),
    )) === recoveryBefore,
    '403 leaves the scoped recovery bytes unchanged.',
  );
  check(page.url().endsWith('/workflows'), '403 preserves the verified editor session.');
  await scan('forbidden-with-applied-draft');
  await capture('flowdesk-forbidden-retained-draft.png');
  await page.route('**/api/workflow-runs/*', (route) => route.abort('connectionfailed'), {
    times: 1,
  });
  await page.getByRole('button', { name: 'Load Run', exact: true }).click();
  await feedback('connection').waitFor();
  await waitIdle();
  check(
    (await feedback('connection').innerText()).includes('Execution status is unknown'),
    'Retrieval connection loss does not fabricate a terminal run failure.',
  );
  check(
    (await page.locator('[data-recorded-failure]').count()) === 0,
    'No recorded execution failure is synthesized after GET loss.',
  );
  check(
    (await page.locator('#run-id').inputValue()) === runId,
    'Failed retrieval retains the original run ID.',
  );
  await scan('unknown-retrieval-with-applied-draft');
  await capture('flowdesk-service-unavailable.png');
  await page.route(
    '**/api/workflow-runs/*',
    (route) =>
      route.fulfill({
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
        contentType: 'application/json',
        body: JSON.stringify({ id: runId, status: 'failed' }),
      }),
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Retry result', exact: true }).click();
  await feedback('confirmation').waitFor();
  await waitIdle();
  check(
    (await feedback('confirmation').innerText()).includes('Response not confirmed'),
    'Malformed HTTP 200 is an invalid confirmation, not a recorded failure.',
  );
  await page.getByRole('button', { name: 'Retry result', exact: true }).click();
  await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
  check(
    (await page.locator('[data-feedback-category]').count()) === 0,
    'A successful new retrieval clears prior service feedback.',
  );
  check(
    (await page.locator('#workflow-name').inputValue()) === 'Applied draft retained after denial',
    'Retrieval retries preserve applied unsaved edits.',
  );
  await page.evaluate(() => (window.confirm = () => true));
  await page.getByRole('button', { name: 'Lock workspace', exact: true }).click();
  await login(reader);
  check(
    (await page.locator('[data-feedback-category]').count()) === 0,
    'A different principal receives no old feedback.',
  );
  check(
    (await page.locator('#run-id').inputValue()) === '',
    'Reader mount receives no old inspected run ID.',
  );
  check(
    !(await page.locator('main').innerText()).includes('Applied draft retained after denial'),
    'Reader does not acquire the operator applied frame or recovery offer.',
  );
  check(
    (await page
      .getByRole('button', { name: 'Planner updated externally', exact: true })
      .count()) === 1,
    'Reader library is obtained freshly after verified access transition.',
  );
  const denied = await api('POST', '/api/workflow-runs', {}, reader);
  check(
    denied.status === 403 && denied.cacheControl === 'no-store',
    'Real reader direct rejection also carries no-store.',
  );
  const failed = await api('POST', '/api/workflow-runs', {
    submissionId: await page.evaluate(() => crypto.randomUUID()),
    workflowId: 'product-plan',
    workflowRevision: saved.body.revision,
    idea: '; ;',
  });
  check(
    failed.status === 201 && failed.body.status === 'failed',
    'An explicit operator fixture submission records a genuine educational executor failure.',
  );
  await page.locator('#run-id').fill(failed.body.runId);
  await page.getByRole('button', { name: 'Load Run', exact: true }).click();
  await page.locator('[data-recorded-failure]').waitFor();
  check(
    (await page.locator('[data-recorded-failure]').innerText()).includes(
      'This is a stored outcome',
    ),
    'Validated failed run is identified as a recorded execution outcome.',
  );
  check(
    (await page.locator('[data-feedback-category]').count()) === 0,
    'Recorded execution failure is separate from service failure feedback.',
  );
  await scan('recorded-educational-failure');
  await page
    .locator('section[aria-labelledby="inspector-heading"]')
    .screenshot({ path: evidence + '/flowdesk-recorded-execution-failure.png' });
  screenshots.push('flowdesk-recorded-execution-failure.png');
  check(
    responses.every((r) => r.cacheControl === 'no-store'),
    'Every observed API response, including controlled rejections, declares no-store.',
  );
  const posts = responses.filter((r) => r.method === 'POST' && r.path === '/api/workflow-runs');
  check(
    posts.length === 3,
    'Journey issues two deliberate operator fixture submissions and one denied reader probe; GET retries create no run POST.',
  );
  return {
    observations,
    responses,
    scans,
    screenshots,
    runId,
    controlledFaults: [
      'library connection abort',
      'workflow save fulfilled 403',
      'result connection abort',
      'malformed HTTP 200 result',
    ],
    note: 'Faults exercise client feedback. Independent backend tests establish actual no-store rejection behavior.',
  };
}
