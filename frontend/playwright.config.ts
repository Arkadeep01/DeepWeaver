import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests', testMatch:'*.spec.ts', workers:1, timeout:45_000,
  use:{baseURL:'http://127.0.0.1:5174',headless:true,
    launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}},
  webServer:{command:'npm run dev -- --port 5174 --strictPort',url:'http://127.0.0.1:5174',reuseExistingServer:false,timeout:60_000},
});

