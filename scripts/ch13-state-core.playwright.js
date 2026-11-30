// Playwright MCP companion function, not an installed E2E runner.
// Stage-one checks against isolated backend data. No new screenshot is required.
async function ch13StateCore(page) {
  const base = page.__ch13Base ?? 'http://127.0.0.1:4300';
  const checks = [];
  const check = (condition, label) => {
    if (!condition) throw new Error(label);
    checks.push(label);
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const screenshot = async (name, locator = page) => {
    if (page.__ch13CoreEvidenceDir)
      await locator.screenshot({
        path: `${page.__ch13CoreEvidenceDir}/${name}.png`,
        ...(locator === page ? { fullPage: true } : {}),
      });
  };
  let posts = 0;
  const count = (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/workflow-runs')) posts++;
  };
  page.on('request', count);
  try {
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.goto(`${base}/workflows`);
    await page.getByText('Library loaded.', { exact: true }).waitFor();
    check(
      (await page.locator('[data-workflow-id]').count()) === 0,
      'Isolated library starts empty',
    );
    for (const name of ['Planner', 'Reviewer']) {
      await button('New Persona').click();
      for (const [field, value] of Object.entries({
        name,
        role: name,
        instructions: `${name}: handle the product plan.`,
        provider: 'educational',
        model: 'educational-v1',
      }))
        await page.locator(`#persona-${field}`).fill(value);
      await button('Save Persona').click();
      await page.locator('app-persona-form').waitFor({ state: 'hidden' });
    }
    check(
      (await page.locator('[data-persona-id]').count()) === 2,
      'Personas saved through real UI/API',
    );
    await button('Create Workflow').click();
    await page.locator('#workflow-name').fill('Product plan');
    await page.locator('#workflow-name').press('Enter');
    const ids = {};
    for (const [key, kind, label, operation, persona] of [
      ['input', 'input', 'Idea'],
      ['plan', 'agent', 'Planner', 'plan', 'Planner'],
      ['review', 'agent', 'Reviewer', 'review', 'Reviewer'],
      ['condition', 'condition', 'Review decision'],
      ['approved', 'output', 'Approved plan'],
      ['revision', 'output', 'Needs revision'],
    ]) {
      await button(`Add ${kind}`).click();
      await page.waitForFunction((known) => {
        const selected = document.querySelector('[data-node-id][aria-pressed="true"]');
        return selected && !known.includes(selected.getAttribute('data-node-id'));
      }, Object.values(ids));
      ids[key] = await page
        .locator('[data-node-id][aria-pressed="true"]')
        .getAttribute('data-node-id');
      await page.locator('#node-label').fill(label);
      if (operation) {
        await page.locator('#node-operation').selectOption(operation);
        await page.locator('#node-persona').selectOption({ label: persona });
      }
      await button('Apply Node Settings').click();
      await page.waitForFunction(
        ({ id, text }) =>
          document.querySelector(`[data-node-id="${id}"] strong`)?.textContent === text,
        { id: ids[key], text: label },
      );
    }
    for (const [source, output, target, input] of [
      ['input', 'idea', 'plan', 'idea'],
      ['plan', 'plan', 'review', 'plan'],
      ['review', 'review', 'condition', 'review'],
      ['condition', 'approved', 'approved', 'review'],
      ['condition', 'revision', 'revision', 'review'],
    ]) {
      await page.locator('#source-port').selectOption(`${ids[source]}:${output}`);
      await page.locator('#target-port').selectOption(`${ids[target]}:${input}`);
      await button('Connect Ports').click();
    }
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.connection-list li').length === 5 &&
        document.querySelectorAll('[aria-label="Draft findings"] li').length === 0,
    );
    check(
      (await page.getByLabel('Draft findings').locator('li').count()) === 0,
      'Six-node graph has valid connections and personas',
    );
    await button('Save Workflow').click();
    await page.getByText('Workflow saved.', { exact: true }).waitFor();
    const workflowId = await page.locator('[data-workflow-id]').getAttribute('data-workflow-id');
    check(workflowId !== 'session-workflow', 'Workflow uses its own UUID');
    await page.reload();
    await page.getByText('Library loaded.', { exact: true }).waitFor();
    await page.locator(`[data-workflow-id="${workflowId}"]`).click();
    await page.locator(`[data-node-id="${ids.input}"]`).waitFor();
    check(
      (await page.locator('[data-node-id]').count()) === 6 &&
        (await page.locator('[data-persona-id]').count()) === 2,
      'Saved library and graph restored after reload',
    );
    await screenshot('flowdesk-restored-library');

    const runIds = [];
    for (const [idea, status, branch] of [
      ['Draft release notes; Review acceptance criteria', 'completed', 'approved'],
      ['Draft release notes', 'completed', 'revision'],
      ['; ;', 'failed', null],
    ]) {
      await page.locator('#run-idea').fill(idea);
      const previousId = await page.locator('#run-id').inputValue();
      await button('Run Saved Workflow').click();
      await page.waitForFunction((previous) => {
        const id = document.querySelector('#run-id')?.value;
        return id && id !== previous;
      }, previousId);
      await page.getByText(`Recorded run loaded: ${status}.`, { exact: true }).waitFor();
      const id = await page.locator('#run-id').inputValue();
      runIds.push(id);
      const response = await page.request.get(`${base}/api/workflow-runs/${id}`);
      check(response.ok(), `Recorded ${status} run is retrievable`);
      const record = await response.json();
      check(
        record.snapshot.workflow.draft.id === workflowId && record.snapshot.idea === idea,
        `Run snapshot matches submitted ${idea}`,
      );
      if (branch) {
        const condition = record.nodeResults.find((node) => node.nodeId === ids.condition);
        check(condition.selectedOutput === branch, `Actual ${branch} branch recorded`);
        const inactive = record.nodeResults.find(
          (node) => node.nodeId === ids[branch === 'approved' ? 'revision' : 'approved'],
        );
        check(
          inactive.status === 'skipped' && !inactive.output,
          'Inactive branch has no fabricated output',
        );
        await page.locator('#run-step').selectOption(ids.condition);
        if (branch === 'approved')
          await screenshot('flowdesk-recorded-run', page.locator('.inspector'));
      } else
        check(
          record.error.code === 'execution-failed',
          'Empty plan produces a recorded execution failure',
        );
    }
    check(new Set(runIds).size === 3, 'Each deliberate submission has a distinct run ID');

    let failGet = true;
    const failResult = async (route) => {
      if (failGet) {
        failGet = false;
        await route.abort('failed');
      } else await route.continue();
    };
    await page.route('**/api/workflow-runs/*', failResult);
    await page.locator('#run-idea').fill('Draft release notes; Review acceptance criteria');
    await button('Run Saved Workflow').click();
    await button('Retry result').waitFor();
    const beforeRetry = posts;
    await button('Retry result').click();
    await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
    check(
      posts === beforeRetry,
      'Retry result performs GET without a second POST (GET failure injected)',
    );
    await page.unroute('**/api/workflow-runs/*', failResult);

    await button('New Persona').click();
    for (const [field, value] of Object.entries({
      name: 'Retained persona draft',
      role: 'Review',
      instructions: 'Keep these instructions after a failed save.',
      provider: 'educational',
      model: 'educational-v1',
    }))
      await page.locator(`#persona-${field}`).fill(value);
    const failSave = (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'storage-failure',
          message: 'Controlled storage failure for the chapter check.',
        }),
      });
    await page.route('**/api/personas/*', failSave);
    await button('Save Persona').click();
    await page.locator('#persona-save-error').waitFor();
    check(
      (await page.locator('#persona-name').inputValue()) === 'Retained persona draft',
      'Injected save failure retains entered text',
    );
    check(await button('Save Persona').isEnabled(), 'Explicit save retry is available');
    await screenshot('flowdesk-save-error', page.locator('.configuration'));
    await page.unroute('**/api/personas/*', failSave);
    await button('Cancel').click();
    await page.locator('#run-id').fill(runIds[0]);
    await button('Load Run').click();
    await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
    await page.locator('#workflow-name').fill('A temporary applied name');
    await page.locator('#workflow-name').press('Enter');
    check(
      (await page.locator(`[data-workflow-id="${workflowId}"]`).innerText()) === 'Product plan',
      'Applied rename does not mutate library name',
    );
    await page.locator('#workflow-name').fill('Product plan');
    await page.locator('#workflow-name').press('Enter');
    check(
      !(await page.locator('.canvas').innerText()).includes('Unsaved workflow changes.'),
      'Returning to saved content clears dirty without a write',
    );
    await page.locator('#workflow-name').fill('Unaccepted temporary name');
    await page.locator('#workflow-name').press('Escape');
    check(
      (await page.locator('#workflow-name').inputValue()) === 'Product plan',
      'Escape restores applied name',
    );
    await page.locator(`[data-node-id="${ids.review}"]`).click();
    await page.locator('#node-label').fill('Keep this unapplied text');
    await page.locator('#run-id').fill(runIds[0]);
    await button('Load Run').click();
    await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
    check(
      (await page.locator('#node-label').inputValue()) === 'Keep this unapplied text',
      'Historical GET does not reset form input',
    );
    await page.evaluate(() => {
      window.__ch13Confirm = window.confirm;
      window.confirm = () => false;
    });
    await page.locator(`[data-node-id="${ids.plan}"]`).click();
    check(
      (await page.locator(`[data-node-id="${ids.review}"]`).getAttribute('aria-pressed')) ===
        'true',
      'Cancelled discard preserves selection (controlled decision)',
    );
    check(
      (await page.locator('#node-label').inputValue()) === 'Keep this unapplied text',
      'Cancelled discard preserves entered fields',
    );
    await page.evaluate(() => {
      window.confirm = window.__ch13Confirm;
    });
    await page.locator('#node-label').fill('Reviewer');
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('button')].find(
          (b) => b.textContent.trim() === 'Save Workflow',
        )?.disabled === false,
    );
    await button('Remove Node').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-node-id]').length === 5);
    check(
      (await page.locator('.connection-list li').count()) === 3 &&
        (await page.locator('#node-label').count()) === 0,
      'Deletion updates connections and empty inspector together',
    );
    check(
      await page.locator('#canvas-heading').evaluate((el) => document.activeElement === el),
      'Accepted deletion restores canvas focus',
    );
    await page.evaluate(() => {
      window.__ch13Confirm = window.confirm;
      window.confirm = () => true;
    });
    await page.locator(`[data-workflow-id="${workflowId}"]`).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-node-id]').length === 6);
    await page.evaluate(() => {
      window.confirm = window.__ch13Confirm;
      delete window.__ch13Confirm;
    });
    return {
      checks,
      workflowId,
      runIds,
      submissions: posts,
      screenshotDirectory: page.__ch13CoreEvidenceDir ?? null,
      restartCheck: 'Must stop/start the backend separately, then retrieve runIds[0].',
    };
  } finally {
    page.off('request', count);
    await page.evaluate(() => {
      if (window.__ch13Confirm) {
        window.confirm = window.__ch13Confirm;
        delete window.__ch13Confirm;
      }
    });
  }
}
