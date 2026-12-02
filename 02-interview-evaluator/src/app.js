import express from 'express';
import { validateEvaluateRequest } from './validation.js';

/**
 * Builds the Express app. The evaluator is injected so the HTTP layer
 * can be tested without making real (paid) model calls.
 */
export function createApp({ evaluate }) {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.post('/interview/evaluate', async (req, res) => {
    const validation = validateEvaluateRequest(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: 'Invalid request.', details: validation.errors });
    }

    try {
      const response = await evaluate(validation.value);
      if (typeof response !== 'string' || response.trim() === '') {
        throw new Error('Empty model response.');
      }
      return res.status(200).json({ response });
    } catch (err) {
      console.error(
        `[interview/evaluate] upstream failure: ${err.message}${err.cause ? ` (${err.cause.message})` : ''}`
      );
      return res
        .status(502)
        .json({ error: 'The AI service is currently unavailable. Please try again later.' });
    }
  });

  app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }));

  // Malformed JSON / oversized body / unexpected errors
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must be valid JSON.' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large.' });
    }
    console.error('[unhandled]', err.message);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
