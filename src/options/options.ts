// Settings page: Google sign-in, the OpenRouter key and the AI models.
import { send, type Channel } from '../messages.ts';
import {
  DEFAULT_MODELS,
  fetchCatalog,
  loadModels,
  MAX_MODELS,
  type CatalogModel,
  type Model,
} from '../models.ts';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function say(note: HTMLElement, text: string, mood: 'good' | 'bad' | '' = ''): void {
  note.textContent = text;
  note.classList.toggle('good', mood === 'good');
  note.classList.toggle('bad', mood === 'bad');
}

/** Runs a task started by a button, and shows a failure next to that button. */
async function run(button: HTMLButtonElement, note: HTMLElement, task: () => Promise<void>) {
  button.disabled = true;
  say(note, 'Working…');
  try {
    await task();
  } catch (error) {
    say(note, error instanceof Error ? error.message : String(error), 'bad');
  } finally {
    button.disabled = false;
  }
}

// YouTube account

const signIn = byId<HTMLButtonElement>('sign-in');
const signOut = byId<HTMLButtonElement>('sign-out');
const accountNote = byId('account-note');

function showAccount(channel: Channel | null): void {
  byId('account').textContent = channel ? channel.title : 'Not signed in';
  signIn.hidden = channel !== null;
  signOut.hidden = channel === null;
  say(accountNote, '');
}

signIn.addEventListener('click', () =>
  run(signIn, accountNote, async () => showAccount(await send('signIn', {})))
);
signOut.addEventListener('click', () =>
  run(signOut, accountNote, async () => showAccount(await send('signOut', {})))
);

// OpenRouter key

const keyInput = byId<HTMLInputElement>('api-key');
const keyForm = byId<HTMLFormElement>('key-form');
const keyNote = byId('key-note');

async function checkKey(key: string): Promise<void> {
  const response = await fetch('https://openrouter.ai/api/v1/key', {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (response.status === 401) throw new Error('OpenRouter does not accept this key.');
  if (!response.ok) throw new Error(`Saved, but not checked (error ${response.status}).`);
  const free = (await response.json()).data?.free_model_daily_requests;
  const usage = free ? ` ${free.used} of ${free.limit} free requests used today.` : '';
  say(keyNote, `The key works.${usage}`, 'good');
}

keyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  run(keyForm.querySelector('button')!, keyNote, async () => {
    const openRouterKey = keyInput.value.trim();
    if (!openRouterKey) {
      await chrome.storage.local.remove('openRouterKey');
      say(keyNote, 'Key removed.');
      return;
    }
    await chrome.storage.local.set({ openRouterKey });
    await checkKey(openRouterKey);
  });
});

// AI models

const RANKS = ['First choice', 'Backup', 'Second backup'];
const modelsNote = byId('models-note');
let catalog: CatalogModel[] = [];

const price = ({ cost }: CatalogModel) =>
  cost === 0 ? 'Free' : `about $${cost.toFixed(2)} per 1,000 videos`;

function optionGroup(label: string, models: CatalogModel[]): HTMLOptGroupElement {
  const group = document.createElement('optgroup');
  group.label = label;
  const sorted = models.toSorted((a, b) => a.name.localeCompare(b.name));
  group.append(
    ...sorted.map((model) => {
      const label = model.cost === 0 ? model.name : `${model.name} (${price(model)})`;
      return new Option(label, model.id);
    })
  );
  return group;
}

function modelRow(rank: number, chosen: Model | undefined): HTMLLIElement {
  const select = document.createElement('select');
  select.id = `model-${rank}`;
  if (rank > 0) select.append(new Option('None', ''));
  const listed = catalog.find((model) => model.id === chosen?.id);
  if (chosen && !listed) {
    const reason = catalog.length ? ' (no longer offered)' : '';
    select.append(new Option(chosen.name + reason, chosen.id));
  }
  select.append(
    optionGroup(
      'Free',
      catalog.filter((model) => model.cost === 0)
    ),
    optionGroup(
      'Paid',
      catalog.filter((model) => model.cost > 0)
    )
  );
  select.value = chosen?.id ?? '';
  select.disabled = !catalog.length;
  select.addEventListener('change', () => saveModels());

  const label = document.createElement('label');
  label.htmlFor = select.id;
  label.textContent = RANKS[rank] ?? '';

  const note = document.createElement('p');
  note.className = 'note';
  note.role = 'status';
  if (listed) say(note, price(listed));

  const test = document.createElement('button');
  test.textContent = 'Test';
  test.ariaLabel = `Test ${label.textContent.toLowerCase()}`;
  test.disabled = !chosen;
  test.addEventListener('click', () =>
    run(test, note, async () => {
      const { seconds, correct } = await send('testModel', { model: chosen! });
      const time = `${seconds.toFixed(1)} seconds`;
      if (correct) say(note, `Right answer in ${time}.`, 'good');
      else say(note, `Wrong answer to an easy question, in ${time}.`, 'bad');
    })
  );

  const line = document.createElement('div');
  line.className = 'line';
  line.append(select, test);
  const row = document.createElement('li');
  row.append(label, line, note);
  return row;
}

function showModels(models: Model[]): void {
  const rows = Array.from({ length: MAX_MODELS }, (_, rank) => modelRow(rank, models[rank]));
  byId('models').replaceChildren(...rows);
}

async function saveModels(): Promise<void> {
  const current = await loadModels();
  const ids = [...byId('models').querySelectorAll('select')].map((select) => select.value);
  const models = [...new Set(ids)].flatMap((id): Model[] => {
    const model = catalog.find((item) => item.id === id) ?? current.find((item) => item.id === id);
    return model ? [{ id: model.id, name: model.name, effort: model.effort }] : [];
  });
  await chrome.storage.local.set({ models });
  showModels(models);
  say(modelsNote, 'Saved.', 'good');
}

byId('reset-models').addEventListener('click', async () => {
  await chrome.storage.local.remove('models');
  showModels(DEFAULT_MODELS);
  say(modelsNote, 'Back to the free defaults.', 'good');
});

// Start: the parts load on their own, so a slow or failing one does not hold up the others.

send('getAccount', {}).then(showAccount, (error: Error) => say(accountNote, error.message, 'bad'));

chrome.storage.local.get('openRouterKey').then(async ({ openRouterKey }) => {
  if (!openRouterKey) return;
  keyInput.value = openRouterKey as string;
  await checkKey(openRouterKey as string).catch((error) => say(keyNote, error.message, 'bad'));
});

loadModels().then(async (models) => {
  showModels(models);
  try {
    catalog = await fetchCatalog();
    showModels(models);
  } catch {
    say(modelsNote, 'The list of models could not be loaded. Reload the page to try again.', 'bad');
  }
});
