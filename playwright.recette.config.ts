import { defineConfig } from '@playwright/test'

/** Recette sur vrais builds : chaque test tient son propre serveur HTTP et son profil. */
export default defineConfig({
  testDir: './tests/recette',
  outputDir: './test-results-recette',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  use: { locale: 'fr-FR' },
  timeout: 120_000,
  reporter: [['list']],
  projects: [
    { name: 'chromium', metadata: { moteur: 'chromium' } },
    { name: 'webkit', metadata: { moteur: 'webkit' } },
  ],
})
