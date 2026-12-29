// Asks Claude what a cover should show. The key comes from the environment (ANTHROPIC_API_KEY); it is never sent to a page.
import Anthropic from '@anthropic-ai/sdk'; import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { SCHEMA, brief, fromIdea } from '../blog/art/brief.js';

export const hasKey = (env = process.env) => !!(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE);
// gives idea({ title, description, details, avoid }) → a scene ready to draw, or null when Claude had nothing usable
export function claude({ client = new Anthropic({ timeout: 60_000, maxRetries: 1 }), model = 'claude-opus-5-6', log = console.warn } = {}) {
  return async function idea({ title, description = '', details = '', avoid = [] }) {
    try {
      const r = await client.beta.messages.parse({
        model, max_tokens: 16000, output_config: { effort: 'medium', format: betaJSONSchemaOutputFormat(SCHEMA) },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', // if the model declines a title, another Claude model picks it up
        messages: [{ role: 'user', content: brief({ title, description, details, avoid }) }],
      });
      if (r.stop_reason !== 'end_turn') { log(`cover: no scene from Claude (${r.stop_reason})`); return null; }
      return fromIdea(r.parsed_output, { title: details ? `${title}|${details}` : title, avoid, details });
    } catch (e) { log(`cover: Claude could not be asked (${e.status || e.name}: ${String(e.message).slice(0, 200)})`); return null; }
  };
}
