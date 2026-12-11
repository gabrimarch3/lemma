import { Config } from '@remotion/cli/config';

// Chromium già installato nel container (headless shell).
if (process.env.REMOTION_BROWSER) Config.setBrowserExecutable(process.env.REMOTION_BROWSER);
