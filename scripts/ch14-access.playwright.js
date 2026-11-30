async function ch14Access(page) {
  const base = page.__ch14Base || 'http://127.0.0.1:54400';
  const keys = page.__ch14Credentials;
  const evidence = page.__ch14EvidenceDir;
  if (!keys?.reader || !keys?.operator || !evidence || !page.__ch14Fixture)
    throw new Error(
      'Supply isolated synthetic credentials, fixture value and existing evidence directory.',
    );
  const fixture = page.__ch14Fixture;
  const observations = [];
  page.__ch14Observations = observations;
  page.__ch14Phase = 'initialization';
  const scans = [];
  const requests = [];
  if (page.__ch14Recorder) page.off('request', page.__ch14Recorder);
  const recorder = (request) => {
    const url = new URL(request.url());
    if (url.origin === new URL(base).origin && url.pathname.startsWith('/api/'))
      requests.push({ method: request.method(), path: url.pathname });
  };
  page.__ch14Recorder = recorder;
  page.on('request', recorder);
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
    observations.push(message);
  };
  const api = async (method, path, key, body) =>
    page.evaluate(
      async ({ method, path, key, body }) => {
        const reply = await fetch(path, {
          method,
          headers: {
            Authorization: 'Bearer ' + key,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return {
          status: reply.status,
          noStore: reply.headers.get('cache-control'),
          body: await reply.json(),
        };
      },
      { method, path, key, body },
    );
  const login = async (key) => {
    page.__ch14Phase = 'login-after-' + observations.length;
    await page.locator('app-workspace-access').waitFor();
    // Navigation can render the heading before the reactive input finishes binding.
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.getByLabel('Workspace credential', { exact: true }).fill(key);
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      if (
        (await page.getByLabel('Workspace credential', { exact: true }).inputValue()).length ===
          key.length &&
        !(await page.getByRole('button', { name: 'Verify access', exact: true }).isDisabled())
      )
        break;
    }
    await page.getByRole('button', { name: 'Verify access', exact: true }).click();
    await page.getByRole('heading', { name: 'Workflow editor', exact: true }).waitFor();
    await page.getByText('Library loaded.', { exact: true }).waitFor();
  };
  const scan = async (state) => {
    if (!page.__ch14AxePath) return;
    await page.addScriptTag({ path: page.__ch14AxePath });
    const result = await page.evaluate(async () => {
      const report = await window.axe.run(document.querySelector('main'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      });
      return {
        violations: report.violations,
        incomplete: report.incomplete.map((x) => ({ id: x.id, nodes: x.nodes.length })),
      };
    });
    scans.push({ state, ...result });
    check(result.violations.length === 0, 'Scoped axe scan passed: ' + state);
  };
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(base + '/workspace-access');
  await page.evaluate(() => localStorage.clear());
  await page.goto(base + '/workflows');
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  check(
    page.url().endsWith('/workspace-access'),
    'Unauthenticated navigation reaches the access page before mounting the editor.',
  );
  check(
    !requests.some((request) => request.path === '/api/workflow-library'),
    'Guard rejection issues no library request.',
  );
  page.__ch14Phase = 'invalid-credential';
  await page.getByLabel('Workspace credential', { exact: true }).fill('controlled-invalid-key');
  await page.getByRole('button', { name: 'Verify access', exact: true }).click();
  await page.getByRole('alert').waitFor();
  check(
    (await page.getByLabel('Workspace credential', { exact: true }).inputValue()) === '',
    'Failed verification clears the credential input.',
  );
  await scan('access-denied');
  await page.locator('main').screenshot({ path: evidence + '/flowdesk-access-denied.png' });
  for (const persona of fixture.personas) {
    const reply = await api(
      'PUT',
      '/api/personas/' + encodeURIComponent(persona.id),
      keys.operator,
      persona,
    );
    check(reply.status === 200, 'Operator fixture persona confirmed: ' + persona.id);
  }
  const saved = await api(
    'PUT',
    '/api/workflows/' + fixture.workflow.draft.id,
    keys.operator,
    fixture.workflow.draft,
  );
  check(saved.status === 200, 'Operator fixture workflow saved through the real API.');
  const before = await api('GET', '/api/workflow-library', keys.operator);
  await login(keys.reader);
  await page.locator('[data-workflow-id="' + fixture.workflow.draft.id + '"]').click();
  await page
    .locator('#run-idea')
    .fill('Research customer needs; Review the proposed delivery plan');
  check(
    await page.getByRole('button', { name: 'Save Workflow', exact: true }).isDisabled(),
    'Reader Save is disabled.',
  );
  check(
    await page.getByRole('button', { name: 'Run Saved Workflow', exact: true }).isDisabled(),
    'Reader Run is disabled even with a saved runnable graph and input.',
  );
  const denied = await api('POST', '/api/workflow-runs', keys.reader, {
    workflowId: saved.body.draft.id,
    workflowRevision: saved.body.revision,
    idea: 'Denied operation',
  });
  check(
    denied.status === 403 && denied.body.code === 'forbidden',
    'A direct reader POST is rejected independently of the UI.',
  );
  const after = await api('GET', '/api/workflow-library', keys.reader);
  check(
    JSON.stringify(before.body) === JSON.stringify(after.body) && denied.noStore === 'no-store',
    'Denied submission leaves the actual saved library unchanged and disallows caching.',
  );
  await scan('reader-workspace');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: evidence + '/flowdesk-reader-access.png' });
  await page.locator('#workflow-name').fill('Reader scoped draft');
  await page.locator('#workflow-name').press('Enter');
  await page.locator('[data-node-id="review"]').click();
  await page.locator('#node-label').fill('Unapplied reader label');
  await page.evaluate(() => {
    window.confirm = () => false;
  });
  await page.getByRole('link', { name: 'Task example', exact: false }).click();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  check(
    page.url().endsWith('/workflows') &&
      (await page.locator('#node-label').inputValue()) === 'Unapplied reader label',
    'Cancelled route departure preserves unapplied form input.',
  );
  await page.getByRole('button', { name: 'Lock workspace', exact: true }).click();
  check(
    page.url().endsWith('/workflows') &&
      (await page.locator('#node-label').inputValue()) === 'Unapplied reader label',
    'Cancelled Lock preserves the grant and unapplied field.',
  );
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await page.getByRole('button', { name: 'Lock workspace', exact: true }).click();
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  const readerRecord = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('flowdesk.workflow-draft.v2:test-workspace:local-reader')),
  );
  check(
    readerRecord.formatVersion === 'v2' &&
      readerRecord.principalId === 'local-reader' &&
      readerRecord.frame.draft.name === 'Reader scoped draft',
    'Reader applied edits are protected in their scoped v2 slot.',
  );
  const legacy = {
    formatVersion: 'v1',
    capturedAt: '2026-10-14T12:00:00.000Z',
    frame: {
      draft: { ...fixture.workflow.draft, name: 'Legacy review draft' },
      selectedNodeId: 'review',
    },
    rememberedSaved: saved.body,
  };
  await page.evaluate(
    (record) => localStorage.setItem('flowdesk.workflow-draft.v1', JSON.stringify(record)),
    legacy,
  );
  await login(keys.operator);
  await page.getByRole('button', { name: 'Claim legacy draft', exact: true }).waitFor();
  check(
    (await page.locator('#workflow-name').count()) === 0,
    'Operator sees an explicit legacy offer without silent restoration.',
  );
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await page.getByRole('button', { name: 'Claim legacy draft', exact: true }).click();
  await page.getByRole('button', { name: 'Restore local draft', exact: true }).waitFor();
  check(
    await page.evaluate(() => localStorage.getItem('flowdesk.workflow-draft.v1') === null),
    'Operator claim writes scoped v2 and removes the legacy slot.',
  );
  await page
    .locator('.recovery-panel')
    .screenshot({ path: evidence + '/flowdesk-scoped-recovery-offer.png' });
  await page.getByRole('button', { name: 'Restore local draft', exact: true }).click();
  await page.locator('#workflow-name').waitFor();
  check(
    (await page.locator('#workflow-name').inputValue()) === 'Legacy review draft',
    'Claimed recovery preserves the applied graph and requires a fresh save.',
  );
  const operatorKey = 'flowdesk.workflow-draft.v2:test-workspace:local-operator';
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    window.__ch14OriginalSetItem = original;
    Storage.prototype.setItem = function (k, value) {
      if (k === key) throw new Error('Controlled recovery write fault');
      return original.call(this, k, value);
    };
  }, operatorKey);
  await page.locator('#workflow-name').fill('Operator unprotected edit');
  await page.locator('#workflow-name').press('Enter');
  await page
    .getByText('Local recovery could not be written. Latest applied edits are not protected.', {
      exact: true,
    })
    .waitFor();
  await page.getByRole('button', { name: 'Lock workspace', exact: true }).click();
  check(
    page.url().endsWith('/workflows') &&
      (await page.locator('#workflow-name').inputValue()) === 'Operator unprotected edit',
    'Failed protection blocks Lock and retains the accepted edit.',
  );
  await page.evaluate(() => {
    Storage.prototype.setItem = window.__ch14OriginalSetItem;
    delete window.__ch14OriginalSetItem;
  });
  await page.getByRole('button', { name: 'Retry local recovery', exact: true }).click();
  await page.getByRole('button', { name: 'Lock workspace', exact: true }).click();
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  await login(keys.operator);
  await page.getByRole('button', { name: 'Restore local draft', exact: true }).click();
  check(
    (await page.locator('#workflow-name').inputValue()) === 'Operator unprotected edit',
    'Reverified operator restores its own protected applied frame.',
  );
  await page.route('**/api/workflow-runs/*', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify({ code: 'unauthenticated', message: 'Controlled access-loss fault.' }),
    }),
  );
  await page.locator('#run-id').fill('00000000-0000-4000-8000-000000000014');
  await page.getByRole('button', { name: 'Load Run', exact: true }).click();
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  await page.unroute('**/api/workflow-runs/*');
  check(
    (await page.getByRole('heading', { name: 'Suspended applied draft', exact: true }).count()) ===
      1 && (await page.locator('#workflow-name').count()) === 0,
    'Controlled active 401 hides the editor and retains a private suspended applied frame.',
  );
  await scan('suspended-access');
  await page.locator('main').screenshot({ path: evidence + '/flowdesk-access-suspended.png' });
  await page.getByLabel('Workspace credential', { exact: true }).fill(keys.reader);
  await page.getByRole('button', { name: 'Verify access', exact: true }).click();
  await page.getByRole('alert').waitFor();
  check(
    (await page.getByRole('alert').textContent()).includes(
      'Suspended edits belong to another access scope',
    ),
    'A different verified principal cannot acquire the suspended operator draft.',
  );
  await login(keys.operator);
  await page.getByRole('button', { name: 'Restore local draft', exact: true }).click();
  check(
    (await page.locator('#workflow-name').inputValue()) === 'Operator unprotected edit',
    'Same-scope reauthentication recovers accepted edits after access loss.',
  );
  const persisted = await page.evaluate(() => ({ ...localStorage }));
  const text = JSON.stringify(persisted);
  check(
    !text.includes(keys.reader) && !text.includes(keys.operator),
    'Neither synthetic credential appears in browser persistence.',
  );
  const finalLibrary = await api('GET', '/api/workflow-library', keys.operator);
  check(
    JSON.stringify(finalLibrary.body) === JSON.stringify(before.body),
    'All access/recovery journeys preserve the saved fixture library.',
  );

  page.off('request', recorder);
  delete page.__ch14Recorder;
  return {
    requests,
    observationCount: observations.length,
    observations,
    scans,
    fixtureWorkflowId: saved.body.draft.id,
    savedRevision: saved.body.revision,
    screenshots: 4,
    controls: [
      'invalid credential',
      'cancelled discard',
      'localStorage setItem failure',
      'injected active 401',
    ],
    status: 'passed',
  };
}
