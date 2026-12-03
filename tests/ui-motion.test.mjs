import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import postcss from 'postcss';

test('menu, press and chart motion is opt-in and does not animate layout', async () => {
  const css = postcss.parse(await readFile(new URL('../app/globals.css', import.meta.url), 'utf8'));
  const animatedSelectors = new Set();
  css.walkDecls(/^(animation|transition|scale)$/, declaration => {
    const { parent } = declaration;
    if (parent.parent.name === 'keyframes') return;
    if (!declaration.value.includes('ui-') && !declaration.value.includes('--motion-') && declaration.prop !== 'scale') return;
    assert.equal(parent.parent.params, '(prefers-reduced-motion: no-preference)');
    animatedSelectors.add(parent.selector);
  });
  for (const target of ['.goal-tab-content', '.order-actions-list:popover-open', '.mobile-nav', '.goal-chart-line', '.sales-bar-item i', '.dashboard-loading', ':active']) {
    assert.ok([...animatedSelectors].some(selector => selector.includes(target)), target);
  }
  css.walkAtRules('keyframes', rule => {
    if (rule.params.startsWith('ui-')) rule.walkDecls(declaration => {
      assert.ok(['opacity', 'translate', 'scale', 'clip-path', 'stroke-dashoffset'].includes(declaration.prop), declaration.prop);
    });
  });
  const app = await readFile(new URL('../app/sales-app.tsx', import.meta.url), 'utf8');
  assert.match(app, /from "motion\/mini"/);
  assert.match(app, /animate\(targets,[\s\S]*?\[authenticated, screen\]/);
  assert.match(app, /animate\(canvas, \{ clipPath/);
});
