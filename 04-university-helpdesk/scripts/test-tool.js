// Step 2 + Step 4: test the plain lookup and the wrapped tool directly (no LLM).
import { getUniversityInformation } from '../src/lookup.js';
import { getUniversityInformationTool } from '../src/tools.js';

console.log('--- plain lookup');
console.log('"  Library "  →', getUniversityInformation('  Library '));
console.log('"hostel wifi" →', getUniversityInformation('hostel wifi'));

console.log('\n--- tool.invoke()');
console.log('valid   →', await getUniversityInformationTool.invoke({ topic: 'fees' }));
console.log('unknown →', await getUniversityInformationTool.invoke({ topic: 'hostel' }));
try {
  await getUniversityInformationTool.invoke({ topic: 42 });
  console.log('invalid type → (unexpectedly accepted)');
} catch (err) {
  console.log('invalid type → rejected by Zod:', err.message.split('\n')[0]);
}
