'use strict';

const {
  createHealthAssistantService, HealthAssistantError, readProviderConfig,
} = require('../src/services/health-assistant.service');

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--live')) {
    console.error('Usage: npm run check:ai-provider -- [--live]');
    process.exitCode = 2;
    return;
  }

  try {
    readProviderConfig(process.env);
    console.log('PASS provider configuration shape');
    if (args[0] === '--live') {
      await createHealthAssistantService().ask('What does the expiration date printed on a medicine package mean in general?');
      console.log('PASS provider answer and disclaimer contract');
    }
  } catch (error) {
    console.error('FAIL', error instanceof HealthAssistantError ? error.code : 'UNEXPECTED_ERROR');
    process.exitCode = 1;
  }
}

main();
