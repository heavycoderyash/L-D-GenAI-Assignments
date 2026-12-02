import express from 'express';

const MAX_PROMPT_LENGTH = 1000;

export function validateChatRequest(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, errors: ['Request body must be a JSON object.'] };
  }
  const { prompt } = body;
  if (typeof prompt !== 'string') return { ok: false, errors: ['prompt is required and must be a string.'] };
  const trimmed = prompt.trim();
  if (!trimmed) return { ok: false, errors: ['prompt must not be empty.'] };
  if (trimmed.length > MAX_PROMPT_LENGTH) {
    return { ok: false, errors: [`prompt must be at most ${MAX_PROMPT_LENGTH} characters.`] };
  }
  return { ok: true, value: { prompt: trimmed } };
}

/**
 * Builds the Express app. `ask` is injected so the HTTP layer can be
 * tested without real model calls.
 */
export function createApp({ ask }) {
  const app = express();
  app.use(express.json({ limit: '8kb' }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.post('/helpdesk/chat', async (req, res) => {
    const validation = validateChatRequest(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: 'Invalid request.', details: validation.errors });
    }

    try {
      const response = await ask(validation.value.prompt);
      if (typeof response !== 'string' || response.trim() === '') throw new Error('Empty agent response.');
      return res.status(200).json({ response });
    } catch (err) {
      console.error(`[helpdesk/chat] upstream failure: ${err.message}${err.cause ? ` (${err.cause.message})` : ''}`);
      return res.status(502).json({ error: 'The AI service is currently unavailable. Please try again later.' });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }));

  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body must be valid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
    console.error('[unhandled]', err.message);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
