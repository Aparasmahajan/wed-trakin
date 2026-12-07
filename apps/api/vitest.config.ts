import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      // No GOOGLE_SHEETS_SPREADSHEET_ID: tests use the in-memory spreadsheet
      GOOGLE_SHEETS_SPREADSHEET_ID: '',
      JWT_SECRET: 'test-secret-test-secret-test-secret-123',
      OTP_DEV_MODE: 'true',
    },
    fileParallelism: false,
    testTimeout: 20000,
  },
});
