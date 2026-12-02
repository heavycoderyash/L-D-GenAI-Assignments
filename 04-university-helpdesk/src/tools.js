import { tool } from 'langchain';
import { z } from 'zod';
import { getUniversityInformation, availableTopics } from './lookup.js';

/**
 * Custom tool: the LLM sees only the name, description and schema.
 * LangChain executes the callback on the server when the model requests it.
 */
export const getUniversityInformationTool = tool(
  async ({ topic }) => {
    const result = getUniversityInformation(topic);
    console.log(
      `[tool] get_university_information topic="${topic}" → ` +
        (result.found ? `FOUND (${result.topic})` : 'NOT FOUND')
    );
    return JSON.stringify(result);
  },
  {
    name: 'get_university_information',
    description:
      'Retrieves the official internal university policy or information for ONE topic. ' +
      `Available topics: ${availableTopics().join(', ')}. ` +
      'Call it once per topic; for questions covering several topics, call it several times. ' +
      'Returns JSON: {found:true, topic, information} or {found:false, message, availableTopics}.',
    schema: z.object({
      topic: z
        .string()
        .trim()
        .min(1)
        .max(50)
        .describe(
          `A single university topic keyword, e.g. "${availableTopics().join('", "')}". ` +
            'Map paraphrases to the closest topic (e.g. "library closing time" → "library", "exam dates" → "examination").'
        ),
    }),
  }
);
