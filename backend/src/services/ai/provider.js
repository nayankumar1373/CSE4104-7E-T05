'use strict';
const { E } = require('../../core/errors');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Dynamic model capability profiles used for token-budgeted understanding
 * (replaces any hardcoded character truncation limit).
 */
const MODEL_PROFILES = {
  'openai/gpt-4o-mini': { contextTokens: 128_000, maxOutputTokens: 8_192, singlePassMaxInput: 16_000, windowTokens: 10_000 },
  'openai/gpt-4o': { contextTokens: 128_000, maxOutputTokens: 8_192, singlePassMaxInput: 18_000, windowTokens: 12_000 },
  'google/gemini-2.0-flash-001': { contextTokens: 128_000, maxOutputTokens: 8_192, singlePassMaxInput: 18_000, windowTokens: 12_000 },
  'google/gemini-2.5-flash': { contextTokens: 128_000, maxOutputTokens: 8_192, singlePassMaxInput: 18_000, windowTokens: 12_000 },
  'anthropic/claude-3.5-haiku': { contextTokens: 200_000, maxOutputTokens: 8_192, singlePassMaxInput: 18_000, windowTokens: 12_000 },
  'nvidia/nemotron': { contextTokens: 128_000, maxOutputTokens: 8_192, singlePassMaxInput: 16_000, windowTokens: 10_000 },
  'google/gemma-4': { contextTokens: 262_144, maxOutputTokens: 8_192, singlePassMaxInput: 16_000, windowTokens: 10_000 },
  'meta-llama/llama-3.3-70b-instruct': { contextTokens: 64_000, maxOutputTokens: 4_096, singlePassMaxInput: 12_000, windowTokens: 8_000 },
  'openrouter/free': { contextTokens: 64_000, maxOutputTokens: 8_192, singlePassMaxInput: 14_000, windowTokens: 9_000 },
  default: { contextTokens: 64_000, maxOutputTokens: 4_096, singlePassMaxInput: 12_000, windowTokens: 8_000 },
};

function getModelProfile(modelId) {
  const raw = String(modelId || '').trim().toLowerCase();
  const base = raw.replace(/:free$/i, '');
  if (MODEL_PROFILES[raw]) return MODEL_PROFILES[raw];
  if (MODEL_PROFILES[base]) return MODEL_PROFILES[base];
  for (const [key, profile] of Object.entries(MODEL_PROFILES)) {
    if (key !== 'default' && base.startsWith(key)) return profile;
  }
  return MODEL_PROFILES.default;
}

/** Strips optional ```json ... ``` fences and extracts the outermost JSON object/array. */
function parseJsonText(raw) {
  if (typeof raw !== 'string') throw new SyntaxError('Empty model response');
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const firstBrace = unfenced.indexOf('{');
    const lastBrace = unfenced.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(unfenced.slice(firstBrace, lastBrace + 1));
    }
    throw new SyntaxError('Malformed JSON in model response');
  }
}

function createAIProvider({ config, db, fetchImpl = globalThis.fetch, fallbackBackoffMs = 1500 }) {
  function resolveModelForTier(tier = 'balanced') {
    if (tier === 'fast' && config.openrouterModelFast) return config.openrouterModelFast;
    if (tier === 'strong' && config.openrouterModelStrong) return config.openrouterModelStrong;
    if (tier === 'balanced' && config.openrouterModelBalanced) return config.openrouterModelBalanced;
    return config.openrouterModel;
  }

  async function logRequest({ userId, feature, model, tokensUsed = null, latencyMs = null, status }) {
    if (!db || !userId) return;
    try {
      await db.query(
        `INSERT INTO ai_request_logs (user_id, feature, provider, model, tokens_used, latency_ms, status)
         VALUES ($1, $2, 'openrouter', $3, $4, $5, $6)`,
        [userId, feature, model || null, tokensUsed, latencyMs, status],
      );
    } catch {
      // Never fail a user request because audit logging threw
    }
  }

  async function callModel({ model, messages, temperature, maxTokens, signal, useJsonFormat = true, disableReasoning = false }) {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openrouterApiKey}`,
      'HTTP-Referer': config.openrouterSiteUrl,
      'X-Title': config.openrouterAppName,
    };

    const reqBody = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(useJsonFormat ? { response_format: { type: 'json_object' } } : {}),
      ...(disableReasoning ? { reasoning: { enabled: false } } : {}),
    };

    const res = await fetchImpl(OPENROUTER_URL, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify(reqBody),
    });

    const text = await res.text();
    let payload;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const detail = payload?.error?.message || `HTTP ${res.status}`;
      const err = new Error(`OpenRouter (${model}) failed [${res.status}]: ${detail}`);
      err.httpStatus = res.status;
      throw err;
    }

    const msg = payload?.choices?.[0]?.message;
    const content = typeof msg?.content === 'string' && msg.content.trim()
      ? msg.content
      : '';
    if (!content) {
      const err = new Error(`OpenRouter (${model}) returned an empty completion`);
      err.emptyCompletion = true;
      throw err;
    }

    const tokensUsed = Number.isFinite(payload?.usage?.total_tokens)
      ? Math.max(0, Math.round(payload.usage.total_tokens))
      : null;

    return { content, tokensUsed, resolvedModel: payload?.model || model };
  }

  /**
   * Calls OpenRouter with model tier selection, primary -> fallback failover,
   * 1 JSON/Zod repair retry, and automatic retry without response_format on 400/empty.
   * Logs every provider attempt to ai_request_logs.
   */
  async function completeJson({
    userId,
    feature,
    systemPrompt,
    userPrompt,
    schema,
    tier = 'balanced',
    model: explicitModel,
    temperature = 0.3,
    maxTokens = 4096,
    allowRepairRetry = true,
    allowFallback = true,
  }) {
    const primaryModel = explicitModel || resolveModelForTier(tier);
    if (!config.openrouterApiKey) {
      await logRequest({ userId, feature, model: primaryModel, latencyMs: 0, status: 'error' });
      throw E.unavailable('AI_NOT_CONFIGURED', 'OpenRouter API key is not configured on the server');
    }

    const models = [primaryModel];
    if (allowFallback) {
      if (config.openrouterModel && !models.includes(config.openrouterModel)) {
        models.push(config.openrouterModel);
      }
      if (config.openrouterFallbackModel && !models.includes(config.openrouterFallbackModel)) {
        models.push(config.openrouterFallbackModel);
      }
    }

    const baseMessages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    let lastErr;

    for (let modelIdx = 0; modelIdx < models.length; modelIdx += 1) {
      const model = models[modelIdx];
      let messages = baseMessages;
      let retryUsed = false;
      const isFreeRouted = model === 'openrouter/free' || model.endsWith(':free');
      let useJsonFormat = !isFreeRouted;
      let retriedEmptyOrFormat = false;

      while (true) {
        const started = Date.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), config.openrouterTimeoutMs || 60_000);
        try {
          const { content, tokensUsed, resolvedModel } = await callModel({
            model,
            messages,
            temperature,
            maxTokens,
            signal: controller.signal,
            useJsonFormat,
            disableReasoning: isFreeRouted || feature === 'knowledge_extract',
          });
          clearTimeout(timer);

          let parsed;
          try {
            parsed = parseJsonText(content);
          } catch (parseErr) {
            const latencyMs = Date.now() - started;
            await logRequest({ userId, feature, model: resolvedModel, tokensUsed, latencyMs, status: 'error' });
            if (allowRepairRetry && !retryUsed) {
              retryUsed = true;
              const echoAssistant = content.length <= 2000;
              messages = echoAssistant
                ? [
                    ...baseMessages,
                    { role: 'assistant', content },
                    {
                      role: 'user',
                      content: `Your previous response was not valid JSON (${parseErr.message}). Return ONLY valid JSON matching the requested schema, with no markdown fences or extra commentary.`,
                    },
                  ]
                : [
                    ...baseMessages,
                    {
                      role: 'user',
                      content: `Your previous response was truncated or invalid JSON (${parseErr.message}). Return a SHORTER, concise, complete valid JSON object matching the requested schema, with no markdown fences.`,
                    },
                  ];
              continue;
            }
            lastErr = parseErr;
            break;
          }

          const checked = schema.safeParse(parsed);
          const latencyMs = Date.now() - started;
          if (!checked.success) {
            await logRequest({ userId, feature, model: resolvedModel, tokensUsed, latencyMs, status: 'error' });
            if (allowRepairRetry && !retryUsed) {
              retryUsed = true;
              const issues = checked.error.issues
                .slice(0, 5)
                .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
                .join('; ');
              const echoAssistant = content.length <= 2000;
              messages = echoAssistant
                ? [
                    ...baseMessages,
                    { role: 'assistant', content },
                    {
                      role: 'user',
                      content: `Your JSON did not match the required schema (${issues}). Return ONLY corrected valid JSON.`,
                    },
                  ]
                : [
                    ...baseMessages,
                    {
                      role: 'user',
                      content: `Your previous JSON did not match the required schema (${issues}). Return a SHORTER, complete valid JSON object matching the schema.`,
                    },
                  ];
              continue;
            }
            lastErr = new Error(`Invalid structured AI output: ${checked.error.issues[0]?.message || 'schema mismatch'}`);
            break;
          }

          await logRequest({ userId, feature, model: resolvedModel, tokensUsed, latencyMs, status: 'success' });
          return { data: checked.data, model: resolvedModel, tokensUsed, latencyMs };
        } catch (err) {
          clearTimeout(timer);
          const latencyMs = Date.now() - started;
          await logRequest({ userId, feature, model, latencyMs, status: 'error' });
          if (
            !retriedEmptyOrFormat &&
            ((useJsonFormat && err.httpStatus === 400) || err.emptyCompletion)
          ) {
            useJsonFormat = false;
            retriedEmptyOrFormat = true;
            continue;
          }
          lastErr = err;
          if ((err.httpStatus === 429 || err.httpStatus === 503) && modelIdx < models.length - 1 && fallbackBackoffMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, fallbackBackoffMs));
          }
          break;
        }
      }
    }

    throw E.badGateway(
      'AI_PROVIDER_ERROR',
      lastErr ? `AI generation failed: ${lastErr.message}` : 'AI provider could not complete the request',
    );
  }

  return {
    completeJson,
    resolveModelForTier,
    getModelProfile: (tierOrModel) => {
      if (tierOrModel === 'fast' || tierOrModel === 'balanced' || tierOrModel === 'strong') {
        return getModelProfile(resolveModelForTier(tierOrModel));
      }
      return getModelProfile(tierOrModel || config.openrouterModel);
    },
  };
}

module.exports = {
  createAIProvider,
  createOpenRouter: createAIProvider,
  parseJsonText,
  getModelProfile,
  MODEL_PROFILES,
  OPENROUTER_URL,
};
