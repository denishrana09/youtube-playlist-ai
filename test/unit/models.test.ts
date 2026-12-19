import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_MODELS, fetchCatalog, MAX_MODELS } from '../../src/models.ts';
import { installFakes } from './fakes.ts';

const model = (id: string, changes: object = {}) => ({
  id,
  name: id,
  architecture: { output_modalities: ['text'] },
  pricing: { prompt: '0', completion: '0' },
  supported_parameters: ['structured_outputs'],
  ...changes,
});

test('without a choice by the user, no model that costs money is asked', () => {
  assert.ok(DEFAULT_MODELS.length <= MAX_MODELS);
  for (const { id } of DEFAULT_MODELS) assert.match(id, /(:|\/)free$/);
});

test('only models that can do the job are offered', async () => {
  const data = [
    model('good'),
    model('no-format', { supported_parameters: [] }),
    model('music', { architecture: { output_modalities: ['text', 'audio'] } }),
    model('unknown-price', { pricing: { prompt: '-1', completion: '-1' } }),
    model('good:batch'),
    model('~good-latest'),
  ];
  installFakes(() => ({ body: { data } }));
  assert.deepEqual(
    (await fetchCatalog()).map(({ id }) => id),
    ['good']
  );
});

test('the cost is estimated for 1,000 videos', async () => {
  const pricing = { prompt: '0.0000001', completion: '0.000001' };
  installFakes(() => ({ body: { data: [model('paid', { pricing })] } }));
  assert.equal((await fetchCatalog())[0]!.cost.toFixed(2), '0.75');
});

const efforts: [reasoning: object | undefined, expected: string | null][] = [
  [{ mandatory: true, supported_efforts: ['max', 'high', 'low'] }, 'low'],
  [{ mandatory: false, supported_efforts: ['high', 'none'] }, 'none'],
  [{ mandatory: true, supported_efforts: ['high', 'none'] }, 'high'],
  [{ mandatory: true }, null],
  [undefined, null],
];
for (const [reasoning, expected] of efforts) {
  test(`thinking ${JSON.stringify(reasoning)} is set to ${expected}`, async () => {
    installFakes(() => ({ body: { data: [model('x', { reasoning })] } }));
    assert.equal((await fetchCatalog())[0]!.effort, expected);
  });
}
