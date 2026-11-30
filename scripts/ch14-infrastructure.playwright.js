async function ch14Infrastructure(page) {
  const base = page.__ch14Base || 'http://127.0.0.1:54700';
  const fixture = page.__ch14Fixture,
    evidence = page.__ch14EvidenceDir;
  if (!fixture || !evidence) throw Error('Supply fixture and existing capture directory.');
  const operator = 'test-operator-' + 'O'.repeat(48),
    reader = 'test-reader-' + 'R'.repeat(48),
    sentinel = 'synthetic-audit-runtime-sentinel';
  const observations = [],
    requests = [],
    scans = [],
    screenshots = [];
  page.__ch14AuditObservations = observations;
  const check = (condition, message) => {
    if (!condition) throw Error(message);
    observations.push(message);
  };
  const forbidden = (value) =>
    [operator, reader, sentinel].some((secret) => value.includes(secret));
  let unsafeBody = false,
    unsafeReply = false;
  if (page.__ch14AuditRecorder) page.off('request', page.__ch14AuditRecorder);
  const recorder = (request) => {
    const url = new URL(request.url());
    if (url.origin === new URL(base).origin && url.pathname.startsWith('/api/')) {
      requests.push({ method: request.method(), path: url.pathname });
      if (request.postData() && forbidden(request.postData())) unsafeBody = true;
    }
  };
  page.__ch14AuditRecorder = recorder;
  page.on('request', recorder);
  const api = async (method, path, body) =>
    page.evaluate(
      async ({ method, path, body, operator }) => {
        const response = await fetch(path, {
          method,
          headers: {
            Authorization: 'Bearer ' + operator,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return { status: response.status, body: await response.json() };
      },
      { method, path, body, operator },
    );
  const scan = async (state) => {
    if (!page.__ch14AxePath) return;
    await page.addScriptTag({ path: page.__ch14AxePath });
    const r = await page.evaluate(async () => {
      const r = await window.axe.run(document.querySelector('main'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      });
      return {
        violations: r.violations,
        incomplete: r.incomplete.map((x) => ({ id: x.id, nodes: x.nodes.length })),
      };
    });
    scans.push({ state, ...r });
    check(r.violations.length === 0, 'Scoped axe scan has zero reported violations: ' + state);
  };
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(base + '/workspace-access');
  await page.evaluate(() => localStorage.clear());
  for (const persona of fixture.personas) {
    const reply = await api('PUT', '/api/personas/' + persona.id, persona);
    check(reply.status === 200, 'Confirmed fixture persona ' + persona.id);
    unsafeReply ||= forbidden(JSON.stringify(reply));
  }
  const saved = await api('PUT', '/api/workflows/product-plan', fixture.workflow.draft);
  check(saved.status === 200, 'Confirmed fixture workflow.');
  unsafeReply ||= forbidden(JSON.stringify(saved));
  for (let i = 0; i < 3; i++) {
    await page.getByLabel('Workspace credential', { exact: true }).fill(operator);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    if (!(await page.getByRole('button', { name: 'Verify access', exact: true }).isDisabled()))
      break;
  }
  await page.getByRole('button', { name: 'Verify access', exact: true }).click();
  await page.getByText('Library loaded.', { exact: true }).waitFor();
  await page.locator('[data-workflow-id="product-plan"]').click();
  let release;
  const held = new Promise((resolve) => (release = resolve));
  let originalReceipt;
  let originalBody;
  await page.route(
    '**/api/workflow-runs',
    async (route) => {
      originalBody = route.request().postDataJSON();
      const response = await route.fetch();
      check(
        response.status() === 201,
        'Server persisted a terminal result before the controlled browser wait expiry.',
      );
      originalReceipt = await response.json();
      unsafeReply ||= forbidden(JSON.stringify(originalReceipt));
      await held;
      try {
        await route.fulfill({ response });
      } catch {
        /* The client already cancelled its waiting request. */
      }
    },
    { times: 1 },
  );
  await page.locator('#run-idea').fill(fixture.idea);
  await page.getByRole('button', { name: 'Run Saved Workflow', exact: true }).click();
  await page.getByText('Service wait expired', { exact: true }).waitFor({ timeout: 15000 });
  check(
    requests.filter((r) => r.method === 'POST' && r.path === '/api/workflow-runs').length === 1,
    'Client wait expiry performs no automatic POST recovery.',
  );
  check(
    await page.getByRole('button', { name: 'Run Saved Workflow', exact: true }).isDisabled(),
    'Unknown submission blocks a replacement Run after the client deadline.',
  );
  check(
    (await page.locator('main').innerText()).includes('A run may exist'),
    'Client expiry reports uncertainty rather than recorded execution-timeout.',
  );
  check(
    (await page.locator('[data-recorded-failure]').count()) === 0,
    'No terminal execution failure is fabricated by client waiting.',
  );
  await scan('client-wait-expired');
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: evidence + '/flowdesk-client-wait-expired.png',
    clip: { x: 0, y: 0, width: 1600, height: 520 },
  });
  screenshots.push('flowdesk-client-wait-expired.png');
  release();
  await page.locator('#run-idea').fill('Edited after waiting');
  let replayBody, replayStatus;
  await page.route(
    '**/api/workflow-runs',
    async (route) => {
      replayBody = route.request().postDataJSON();
      const response = await route.fetch();
      replayStatus = response.status();
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Recover submission', exact: true }).click();
  await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
  check(
    JSON.stringify(replayBody) === JSON.stringify(originalBody),
    'Explicit recovery after actual client timeout uses the frozen original UUID and payload.',
  );
  check(
    replayStatus === 200,
    'Same-identity recovery returns the original terminal receipt with HTTP 200.',
  );
  check(
    (await page.locator('#run-id').inputValue()) === originalReceipt.runId,
    'Recovered result retains the original run ID.',
  );
  const stored = await api('GET', '/api/workflow-runs/' + originalReceipt.runId);
  check(
    stored.body.status === 'completed',
    'Actual server result remained completed while the client was uncertain.',
  );
  unsafeReply ||= forbidden(JSON.stringify(stored));
  await page.locator('#run-idea').fill('Controlled provider classification');
  await page.getByRole('button', { name: 'Run Saved Workflow', exact: true }).click();
  await page.locator('[data-controlled-provider]').waitFor();
  const providerRunId = await page.locator('#run-id').inputValue();
  check(
    (await page.locator('[data-controlled-provider]').innerText()).includes(
      'No live provider call is established',
    ),
    'Provider-failure fixture is explicitly labeled controlled and establishes no live provider call.',
  );
  await scan('controlled-provider-record');
  await page
    .locator('section[aria-labelledby="inspector-heading"]')
    .screenshot({ path: evidence + '/flowdesk-controlled-provider-failure.png' });
  screenshots.push('flowdesk-controlled-provider-failure.png');
  await page.route('**/api/workflow-runs/*', (route) => route.abort('connectionfailed'), {
    times: 1,
  });
  await page.getByRole('button', { name: 'Load Run', exact: true }).click();
  await page.getByText('Service connection unavailable', { exact: true }).waitFor();
  check(
    (await page.locator('[data-feedback-category="connection"]').innerText()).includes(
      'Execution status is unknown',
    ),
    'Separate unavailable retrieval is classified as transport uncertainty.',
  );
  check(
    (await page.locator('[data-controlled-provider]').count()) === 0,
    'A failed retrieval does not keep claiming a newly confirmed provider outcome.',
  );
  check(
    (await page.locator('#run-id').inputValue()) === providerRunId,
    'Unavailable retrieval preserves the inspection run ID.',
  );
  const persistence = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  check(
    !forbidden(persistence) && !unsafeBody && !unsafeReply,
    'Configured synthetic credentials and runtime sentinel are absent from checked browser persistence, domain bodies and API values.',
  );
  check(
    !forbidden(await page.locator('main').innerText()),
    'Visible feedback contains no configured synthetic credential or runtime sentinel.',
  );
  return {
    observations,
    requests,
    scans,
    screenshots,
    originalRunId: originalReceipt.runId,
    providerRunId,
    submissionId: originalBody.submissionId,
    replayStatus,
    controlledFaults: [
      'terminal POST response held until actual 10000 ms client wait expired',
      'provider-failure from isolated test bootstrap executor',
      'result connection abort',
    ],
    scope:
      'Browser values and request bodies are checked without logging authorization headers. Worker environment, disk and captured diagnostic exclusions are asserted separately by backend tests.',
  };
}
