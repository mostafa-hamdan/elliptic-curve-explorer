/**
 * Builds the assistant's AI provider from the settings: OpenAI, when OPENAI_API_KEY is set.
 * Without a key AI mode is off and the offline helper answers every question.
 */
import OpenAI from 'openai';
import type { ServerConfig } from '../config.ts';
import { OPENAI_BASE_URL, openAiProvider } from './openai.ts';
import type { AssistantProvider } from './run.ts';

/** How long one request to the provider may take, in milliseconds. */
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * Build the AI provider.
 *
 * @param config - the server settings.
 * @returns the provider, or null when AI mode is off (no key).
 */
export function createAssistantProvider(config: ServerConfig): AssistantProvider | null {
  if (!config.openaiApiKey) return null;
  return openAiProvider(
    new OpenAI({
      apiKey: config.openaiApiKey,
      baseURL: OPENAI_BASE_URL,
      // No retries: a rate limit or an empty budget goes to the offline helper at once,
      // instead of keeping the student waiting.
      maxRetries: 0,
      timeout: REQUEST_TIMEOUT_MS,
    }),
    {
      model: config.openaiModel,
      effort: config.openaiReasoningEffort,
      onEffortRejected: (effort) =>
        console.warn(
          `OpenAI refused OPENAI_REASONING_EFFORT=${effort} for ${config.openaiModel}; the model's own default is used instead. Change the line in .env.`,
        ),
    },
  );
}

/**
 * One line for the start-up window saying where assistant questions go.
 *
 * @param config - the server settings.
 * @returns the message (never the key itself).
 */
export function describeAiSetup(config: ServerConfig): string {
  return config.openaiApiKey
    ? `The assistant's AI mode sends questions to OpenAI, model ${config.openaiModel}, reasoning effort ${config.openaiReasoningEffort ?? 'the model default'} (at most ${config.aiDailyLimit} a day).`
    : 'The assistant uses its offline helper (no OPENAI_API_KEY in .env).';
}
