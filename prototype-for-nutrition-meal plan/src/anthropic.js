import Anthropic from '@anthropic-ai/sdk';
import { config, assertApiKey } from './config.js';

let client;
function getClient() {
  assertApiKey();
  if (!client) {
    client = new Anthropic({
      apiKey: config.anthropicApiKey,
      // When routing through OpenRouter, point at its Anthropic-compatible
      // endpoint. Undefined baseURL falls back to the Anthropic API default.
      baseURL: config.baseURL,
      // OpenRouter uses these for attribution/ranking; harmless on Anthropic.
      defaultHeaders:
        config.provider === 'openrouter'
          ? {
              'HTTP-Referer': 'https://stilwater-meal-ai.onrender.com',
              'X-Title': 'Nourish Health Portal',
            }
          : undefined,
    });
  }
  return client;
}

/**
 * Plain text completion. Pass `model` to override the default (e.g. a fast model).
 * @param {{system?: string, messages: Array<{role:'user'|'assistant', content:string}>, maxTokens?: number, model?: string}} opts
 * @returns {Promise<string>}
 */
export async function complete({ system, messages, maxTokens = 1024, model }) {
  const res = await getClient().messages.create({
    model: model || config.model,
    max_tokens: maxTokens,
    system,
    messages,
  });
  return res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
}

/**
 * Ask the model for JSON and parse it. Strips ```json fences and any stray prose.
 * @returns {Promise<any>}
 */
export async function completeJSON({ system, messages, maxTokens = 1500, model }) {
  const raw = await complete({ system, messages, maxTokens, model });
  return parseJSON(raw);
}

/**
 * Vision completion: send an image (data URL) + a prompt, parse JSON back.
 * @param {{system?: string, prompt: string, imageDataUrl: string, maxTokens?: number, model?: string}} opts
 */
export async function completeVisionJSON({ system, prompt, imageDataUrl, maxTokens = 700, model }) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/is.exec(imageDataUrl || '');
  if (!m) {
    const err = new Error('A valid image is required.');
    err.status = 400;
    throw err;
  }
  const res = await getClient().messages.create({
    model: model || config.model,
    max_tokens: maxTokens,
    system,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
          { type: 'text', text: prompt },
        ],
      },
    ],
  });
  const raw = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  return parseJSON(raw);
}

export function parseJSON(raw) {
  let text = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  // Grab the outermost JSON object/array if the model added any preamble.
  const first = text.search(/[{[]/);
  const lastObj = text.lastIndexOf('}');
  const lastArr = text.lastIndexOf(']');
  const last = Math.max(lastObj, lastArr);
  if (first !== -1 && last !== -1) text = text.slice(first, last + 1);
  return JSON.parse(text);
}
