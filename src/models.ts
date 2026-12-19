// Which AI models are asked, and what OpenRouter offers.

export interface Model {
  id: string;
  name: string;
  /** How hard the model thinks before it answers, or null if it has no such setting. */
  effort: string | null;
}

export interface CatalogModel extends Model {
  /** Estimated cost in dollars of suggestions for 1,000 videos. Free models cost 0. */
  cost: number;
}

export const MAX_MODELS = 3;

// `npm run test:live` checks that these still exist.
export const DEFAULT_MODELS: Model[] = [
  {
    id: 'prime-intellect/intellect-4:free',
    name: 'Prime Intellect: INTELLECT-4 (free)',
    effort: 'low',
  },
  { id: 'z-ai/glm-5.3:free', name: 'Z.ai: GLM 5.3 (free)', effort: 'low' },
  { id: 'openrouter/free', name: 'Any free model', effort: null },
];

export async function loadModels(): Promise<Model[]> {
  const { models } = await chrome.storage.local.get('models');
  return (models as Model[] | undefined) ?? DEFAULT_MODELS;
}

interface ApiModel {
  id: string;
  name: string;
  architecture: { output_modalities: string[] };
  pricing: { prompt: string; completion: string };
  supported_parameters: string[];
  reasoning?: { mandatory?: boolean; supported_efforts?: string[] | null };
}

/** A little thinking helps the choice. More mostly costs time: many models default to "max". */
const PREFERRED_EFFORTS = ['low', 'minimal', 'none', 'medium', 'high', 'xhigh', 'max'];

function pickEffort(reasoning: ApiModel['reasoning']): string | null {
  const supported = reasoning?.supported_efforts ?? [];
  return (
    PREFERRED_EFFORTS.find(
      (effort) => supported.includes(effort) && !(effort === 'none' && reasoning?.mandatory)
    ) ?? null
  );
}

/** Typical size of one request and its answer, thinking included. */
const INPUT_TOKENS = 2500;
const OUTPUT_TOKENS = 500;

/** The models that can do this job: they answer right away, as text, in a fixed format. */
export async function fetchCatalog(): Promise<CatalogModel[]> {
  const response = await fetch('https://openrouter.ai/api/v1/models');
  if (!response.ok) throw new Error(`OpenRouter answered with error ${response.status}.`);
  const { data } = (await response.json()) as { data: ApiModel[] };
  return data
    .filter(
      (model) =>
        model.supported_parameters.includes('structured_outputs') &&
        model.architecture.output_modalities.join() === 'text' &&
        !model.id.endsWith(':batch') && // Cheaper, but answers hours later.
        !model.id.startsWith('~') && // A second name for a model that is also listed.
        Number(model.pricing.prompt) >= 0 // Negative means the price is not known beforehand.
    )
    .map((model) => ({
      id: model.id,
      name: model.name,
      effort: pickEffort(model.reasoning),
      cost:
        1000 *
        (INPUT_TOKENS * Number(model.pricing.prompt) +
          OUTPUT_TOKENS * Number(model.pricing.completion)),
    }));
}
