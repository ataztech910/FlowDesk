// Playwright MCP companion function. Run after history/recovery with the isolated saved graph.
async function ch13ServiceContext(page) {
  const base = page.__ch13Base ?? 'http://127.0.0.1:4300';
  if (!page.__ch13EvidenceDir) throw new Error('Set page.__ch13EvidenceDir before capture.');
  const key = 'flowdesk.workflow-draft.v1';
  const checks = [];
  const check = (condition, label) => {
    if (!condition) throw new Error(label);
    checks.push(label);
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  let posts = 0;
  const count = (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/workflow-runs')) posts++;
  };
  let failGet = true;
  const failResult = async (route) => {
    if (failGet) {
      failGet = false;
      await route.abort('failed');
    } else await route.continue();
  };
  page.on('request', count);
  try {
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.goto(`${base}/workflows`);
    await page.getByText('Library loaded.', { exact: true }).waitFor();
    if (await button('Restore local draft').count()) {
      await button('Restore local draft').click();
      await button('Save Workflow').click();
      await page.getByText('Workflow saved.', { exact: true }).waitFor();
    }
    const library = await (await page.request.get(`${base}/api/workflow-library`)).json();
    const saved = library.workflows.find((w) => w.draft.name === 'Product plan');
    if (!saved) throw new Error('Create the isolated saved example first.');
    const reviewer = saved.draft.nodes.find((n) => n.kind === 'agent' && n.operation === 'review');
    await page.locator(`[data-workflow-id="${saved.draft.id}"]`).click();
    await page.locator(`[data-node-id="${reviewer.id}"]`).click();
    await page.locator('#node-label').fill('Reviewer');
    await button('Apply Node Settings').click();
    await button('Save Workflow').click();
    await page.getByText('Workflow saved.', { exact: true }).waitFor();
    const confirmed = (
      await (await page.request.get(`${base}/api/workflow-library`)).json()
    ).workflows.find((w) => w.draft.id === saved.draft.id);
    const runIds = [];
    for (const [idea, status, branch] of [
      ['  Draft release notes; Review acceptance criteria  ', 'completed', 'approved'],
      ['Draft release notes', 'completed', 'revision'],
      ['; ;', 'failed', null],
    ]) {
      await page.locator('#run-idea').fill(idea);
      if (runIds.length === 0) await page.route('**/api/workflow-runs/*', failResult);
      const previousId = await page.locator('#run-id').inputValue();
      await button('Run Saved Workflow').click();
      await page.waitForFunction((old) => {
        const value = document.querySelector('#run-id')?.value;
        return value && value !== old;
      }, previousId);
      if (runIds.length === 0) {
        await button('Retry result').waitFor();
        check(
          (await page.locator('.inspector').innerText()).includes('Receipt:'),
          'Known receipt remains after a controlled GET failure',
        );
        const before = posts;
        await button('Retry result').click();
        await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
        check(posts === before, 'GET retry creates no additional execution');
        await page.unroute('**/api/workflow-runs/*', failResult);
      }
      await page.getByText(`Recorded run loaded: ${status}.`, { exact: true }).waitFor();
      const id = await page.locator('#run-id').inputValue();
      runIds.push(id);
      const record = await (await page.request.get(`${base}/api/workflow-runs/${id}`)).json();
      check(
        record.snapshot.workflow.draft.id === confirmed.draft.id &&
          record.snapshot.workflow.revision === confirmed.revision &&
          record.snapshot.idea === idea.trim(),
        `Captured revision and normalized idea match ${status} run`,
      );
      if (branch) {
        const conditionId = confirmed.draft.nodes.find((n) => n.kind === 'condition').id;
        check(
          record.nodeResults.find((r) => r.nodeId === conditionId).selectedOutput === branch,
          `Educational ${branch} branch remains correct`,
        );
      } else
        check(
          record.error.code === 'execution-failed',
          'Execution failure remains a recorded domain outcome',
        );
    }
    check(
      new Set(runIds).size === 3 && posts === 3,
      'Three deliberate submissions have distinct recorded identities',
    );

    await page.locator(`[data-node-id="${reviewer.id}"]`).click();
    await page.locator('#node-label').fill('Reviewer vNext');
    await button('Apply Node Settings').click();
    await page.waitForFunction(
      (key) =>
        JSON.parse(localStorage.getItem(key)).frame.draft.nodes.some(
          (n) => n.label === 'Reviewer vNext',
        ),
      key,
    );
    await page.waitForFunction(() =>
      [...document.querySelectorAll('[data-node-id] strong')].some(
        (n) => n.textContent === 'Reviewer vNext',
      ),
    );
    const before = await page.evaluate((key) => localStorage.getItem(key), key);
    const nodeLabels = await page.locator('[data-node-id] strong').allTextContents();
    const postsBefore = posts;
    await page.locator('#run-id').fill(runIds[0]);
    await button('Load Run').click();
    await page.getByText('Recorded run loaded: completed.', { exact: true }).waitFor();
    await page.locator('#run-step').selectOption(reviewer.id);
    check(posts === postsBefore, 'Historical retrieval issues no new POST');
    check(
      JSON.stringify(await page.locator('[data-node-id] strong').allTextContents()) ===
        JSON.stringify(nodeLabels),
      'Historical retrieval leaves graph labels unchanged',
    );
    check(
      (await page.evaluate((key) => localStorage.getItem(key), key)) === before,
      'Historical retrieval leaves local recovery unchanged',
    );
    check(
      (await page.locator('#node-label').inputValue()) === 'Reviewer vNext',
      'Current selected node keeps the newer label',
    );
    check(
      (await page.locator('.inspector h3').innerText()) === 'Reviewer: completed',
      'Recorded Reviewer result retains its original label',
    );
    check(
      (await page.locator('.inspector').innerText()).includes(confirmed.revision),
      'Inspector identifies the recorded saved revision',
    );
    check(
      (await page.locator('.inspector').innerText()).includes(
        'Selected editor node: Reviewer vNext',
      ),
      'Inspector explains the current draft difference',
    );
    if (page.__ch13AxeScan) await page.__ch13AxeScan('flowdesk-historical-run-context');
    await page
      .locator('.inspector')
      .screenshot({ path: `${page.__ch13EvidenceDir}/flowdesk-historical-run-context.png` });
    return {
      checks,
      workflowId: confirmed.draft.id,
      revision: confirmed.revision,
      reviewerId: reviewer.id,
      runIds,
      submissions: posts,
      screenshot: 'flowdesk-historical-run-context.png',
      viewport: { width: 1600, height: 1100 },
    };
  } finally {
    page.off('request', count);
    await page.unroute('**/api/workflow-runs/*', failResult);
  }
}
