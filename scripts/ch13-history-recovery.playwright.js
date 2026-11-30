// Playwright MCP companion function. Run after state-core created the isolated saved example.
async function ch13HistoryRecovery(page) {
  const base = page.__ch13Base ?? 'http://127.0.0.1:4300';
  if (!page.__ch13EvidenceDir) throw new Error('Set page.__ch13EvidenceDir before capture.');
  const key = 'flowdesk.workflow-draft.v1';
  const checks = [];
  const check = (condition, label) => {
    if (!condition) throw new Error(label);
    checks.push(label);
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const rawRecord = () => page.evaluate((key) => localStorage.getItem(key), key);
  const capture = async (filename, selectors) => {
    if (page.__ch13AxeScan) await page.__ch13AxeScan(filename);
    const boxes = await Promise.all(
      selectors.map((selector) => page.locator(selector).boundingBox()),
    );
    if (boxes.some((b) => !b)) throw new Error('Capture region is missing.');
    const x = Math.min(...boxes.map((b) => b.x)),
      y = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.width)),
      bottom = Math.max(...boxes.map((b) => b.y + b.height));
    await page.screenshot({
      path: `${page.__ch13EvidenceDir}/${filename}.png`,
      clip: { x, y, width: right - x, height: bottom - y },
    });
  };
  let writes = 0,
    posts = 0;
  const count = (request) => {
    if (request.url().includes('/api/')) {
      if (request.method() === 'PUT') writes++;
      if (request.method() === 'POST') posts++;
    }
  };
  page.on('request', count);
  try {
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.goto(`${base}/workflows`);
    await page.evaluate((key) => localStorage.removeItem(key), key);
    await page.reload();
    await page.getByText('Library loaded.', { exact: true }).waitFor();
    const library = await (await page.request.get(`${base}/api/workflow-library`)).json();
    const saved = library.workflows.find((w) => w.draft.name === 'Product plan');
    if (!saved) throw new Error('Create the saved example with the state-core function first.');
    const id = saved.draft.id;
    const reviewer = saved.draft.nodes.find((n) => n.kind === 'agent' && n.operation === 'review');
    await page.locator(`[data-workflow-id="${id}"]`).click();
    await page.locator(`[data-node-id="${reviewer.id}"]`).click();
    await button('Remove Node').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-node-id]').length === 5);
    check(
      (await page.locator('.connection-list li').count()) === 3,
      'Deletion removes attached connections',
    );
    await button('Undo').click();
    await page.locator(`[data-node-id="${reviewer.id}"]`).waitFor();
    check(
      (await page.locator('#node-label').inputValue()) === reviewer.label &&
        (await page.locator('.connection-list li').count()) === 5,
      'Undo restores Reviewer, connections and selection',
    );
    check(await button('Redo').isEnabled(), 'Undo makes redo available');
    await button('Redo').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-node-id]').length === 5);
    check((await page.locator('#node-label').count()) === 0, 'Redo clears removed-node inspector');
    await button('Undo').click();
    await page.locator('#node-label').fill('Reviewer draft');
    await button('Apply Node Settings').click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('[data-node-id] strong')].some(
        (el) => el.textContent === 'Reviewer draft',
      ),
    );
    check(await button('Redo').isDisabled(), 'A new applied edit clears redo');
    const before = JSON.parse(await rawRecord());
    check(
      before.frame.selectedNodeId === reviewer.id &&
        before.rememberedSaved.revision === saved.revision,
      'Recovery stores valid selection and saved provenance',
    );
    check(
      !('undo' in before) && !('run' in before) && !('idea' in before),
      'Recovery excludes history and run data',
    );
    await page.locator('#node-label').fill('Unapplied text excluded');
    const writesBefore = writes,
      postsBefore = posts;
    await page.reload();
    await button('Restore local draft').waitFor();
    await page.getByText('Library loaded.', { exact: true }).waitFor();
    check(
      JSON.stringify(JSON.parse(await rawRecord())) === JSON.stringify(before),
      'Initial library arrival preserves the recovery offer',
    );
    check(
      writes === writesBefore && posts === postsBefore,
      'Reload issues no automatic save or submission',
    );
    check(
      (await page.locator('.recovery-panel').innerText()).includes('Unapplied form input'),
      'The recovery boundary is visible',
    );
    await capture('flowdesk-recovery-offer', ['.recovery-panel']);

    await button('Restore local draft').click();
    await page
      .getByText('Local draft restored. Save explicitly before running.', { exact: true })
      .waitFor();
    const nodeIds = await page
      .locator('[data-node-id]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')));
    const edgeIds = await page
      .locator('[data-connection-id]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-connection-id')));
    check(
      JSON.stringify(nodeIds) === JSON.stringify(before.frame.draft.nodes.map((n) => n.id)),
      'Reload restoration preserves every node identity and order',
    );
    check(
      JSON.stringify(edgeIds) === JSON.stringify(before.frame.draft.connections.map((e) => e.id)),
      'Reload restoration preserves every connection identity and order',
    );
    check(
      (await page.locator('#node-label').inputValue()) === 'Reviewer draft',
      'Applied label returns while unapplied text is excluded',
    );
    check(
      (await button('Undo').isDisabled()) && (await button('Redo').isDisabled()),
      'Restored session starts with empty history',
    );
    check(
      (await button('Run Saved Workflow').isDisabled()) &&
        (await page.locator('.canvas').innerText()).includes('Unsaved workflow changes.'),
      'Restoration requires an explicit confirmed save',
    );
    await page.locator(`[data-node-id="${reviewer.id}"]`).scrollIntoViewIfNeeded();
    await capture('flowdesk-restored-draft', ['.canvas', '.configuration']);
    await button('Save Workflow').click();
    await page.getByText('Workflow saved.', { exact: true }).waitFor();
    check((await rawRecord()) === null, 'Confirmed save removes the matching recovery record');

    await page.locator('#node-label').fill('Protected Reviewer');
    await button('Apply Node Settings').click();
    await page.waitForFunction(
      (key) =>
        JSON.parse(localStorage.getItem(key)).frame.draft.nodes.some(
          (n) => n.label === 'Protected Reviewer',
        ),
      key,
    );
    const prior = await rawRecord();
    await page.evaluate((key) => {
      const original = Storage.prototype.setItem;
      window.__ch13RestoreSetItem = () => {
        Storage.prototype.setItem = original;
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key)
          throw new DOMException('Controlled recovery write fault', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, key);
    await page.locator('#node-label').fill('Applied despite local error');
    await button('Apply Node Settings').click();
    await page
      .getByText('Local recovery could not be written. Latest applied edits are not protected.', {
        exact: true,
      })
      .waitFor();
    check(
      (await rawRecord()) === prior,
      'Injected write failure retains the last protected record',
    );
    check(
      (await page.locator('#node-label').inputValue()) === 'Applied despite local error' &&
        (await button('Undo').isEnabled()),
      'Write failure preserves applied edits and undo',
    );
    await capture('flowdesk-local-recovery-error', [
      '.recovery-panel',
      '.canvas',
      '.configuration',
    ]);
    await page.evaluate(() => {
      window.__ch13RestoreSetItem();
      delete window.__ch13RestoreSetItem;
    });
    await button('Retry local recovery').click();
    await page
      .getByText('Applied edits protected locally. This is not a confirmed server save.', {
        exact: true,
      })
      .waitFor();
    check(
      JSON.parse(await rawRecord()).frame.draft.nodes.some(
        (n) => n.label === 'Applied despite local error',
      ),
      'Explicit retry protects the latest applied frame',
    );
    await button('Save Workflow').click();
    await page.getByText('Workflow saved.', { exact: true }).waitFor();
    return {
      checks,
      workflowId: id,
      reviewerId: reviewer.id,
      writes,
      submissions: posts,
      screenshots: [
        'flowdesk-recovery-offer.png',
        'flowdesk-restored-draft.png',
        'flowdesk-local-recovery-error.png',
      ],
      viewport: { width: 1600, height: 1100 },
    };
  } finally {
    page.off('request', count);
    await page.evaluate(() => {
      if (window.__ch13RestoreSetItem) {
        window.__ch13RestoreSetItem();
        delete window.__ch13RestoreSetItem;
      }
    });
  }
}
