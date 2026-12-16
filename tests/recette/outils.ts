import { test as base, chromium, webkit, devices, expect, type BrowserContext, type Page } from '@playwright/test'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'

export const VERSIONS = process.env.RECETTE_VERSIONS ?? join(process.cwd(), 'tests/recette/versions')
export const versionDe = (nom: string) => join(VERSIONS, nom)

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}

export type Panne = { motif: RegExp; effet: 404 | 500 | 'coupe' | 'tronque' }

/** Se comporte comme GitHub Pages : préfixe, 301 sans barre finale, 404, Range, max-age=600. */
export class Serveur {
  pannes: Panne[] = []
  journal: { url: string; statut: number; range?: string }[] = []
  /** Coupe le serveur après ce nombre de réponses, pour interrompre un précache. */
  couperApres: number | null = null
  retardMs = 0
  private http: Server | null = null
  private prises = new Set<Socket>()
  port = 0
  constructor(public dossier: string, readonly prefixe = '/') {}

  get origine() { return `http://localhost:${this.port}` }
  get adresse() { return this.origine + this.prefixe }

  async demarrer() {
    this.http = createServer((q, r) => void this.repondre(q, r))
    this.http.on('connection', (s) => { this.prises.add(s); s.on('close', () => this.prises.delete(s)) })
    await new Promise<void>((ok, ko) => { this.http!.once('error', ko); this.http!.listen(this.port, 'localhost', ok) })
    this.port = (this.http.address() as { port: number }).port
  }
  async arreter() {
    const http = this.http
    if (!http) return
    this.http = null
    const ferme = new Promise<void>((ok) => http.close(() => ok()))
    for (const s of this.prises) s.destroy()
    await ferme
  }
  private async repondre(q: IncomingMessage, r: ServerResponse) {
    const url = new URL(q.url!, this.origine)
    const range = q.headers.range
    const noter = (statut: number) => this.journal.push({ url: url.pathname, statut, range })
    if (this.couperApres !== null && this.journal.length >= this.couperApres) { void this.arreter(); return }
    if (this.retardMs) await new Promise((ok) => setTimeout(ok, this.retardMs))
    if (this.prefixe !== '/' && url.pathname === this.prefixe.slice(0, -1)) {
      noter(301); r.writeHead(301, { location: this.prefixe }); return void r.end()
    }
    if (!url.pathname.startsWith(this.prefixe)) { noter(404); r.writeHead(404); return void r.end('404') }
    let chemin = decodeURIComponent(url.pathname.slice(this.prefixe.length)) || 'index.html'
    if (chemin.endsWith('/')) chemin += 'index.html'
    const panne = this.pannes.find((p) => p.motif.test(url.pathname))
    if (panne?.effet === 'coupe') { noter(0); return void q.socket.destroy() }
    if (typeof panne?.effet === 'number') { noter(panne.effet); r.writeHead(panne.effet); return void r.end('panne') }
    const fichier = join(this.dossier, chemin)
    if (chemin.includes('..') || !existsSync(fichier) || !statSync(fichier).isFile()) {
      noter(404); r.writeHead(404, { 'content-type': 'text/html' }); return void r.end('<h1>404</h1>')
    }
    const octets = readFileSync(fichier)
    const entetes: Record<string, string | number> = {
      'content-type': TYPES[extname(fichier)] ?? 'application/octet-stream',
      'cache-control': 'max-age=600', 'accept-ranges': 'bytes',
    }
    if (panne?.effet === 'tronque') {
      noter(200); r.writeHead(200, { ...entetes, 'content-length': octets.length })
      r.write(octets.subarray(0, Math.floor(octets.length / 2)))
      return void setTimeout(() => q.socket.destroy(), 50)
    }
    const bornes = range && /bytes=(\d+)-(\d*)/.exec(range)
    if (bornes) {
      const debut = Number(bornes[1]); const fin = bornes[2] ? Number(bornes[2]) : octets.length - 1
      noter(206)
      r.writeHead(206, { ...entetes, 'content-range': `bytes ${debut}-${fin}/${octets.length}`, 'content-length': fin - debut + 1 })
      return void r.end(octets.subarray(debut, fin + 1))
    }
    noter(200); r.writeHead(200, { ...entetes, 'content-length': octets.length }); r.end(octets)
  }
}

export class Appareil {
  contexte!: BrowserContext
  erreurs: string[] = []
  constructor(readonly moteur: 'chromium' | 'webkit', readonly profil: string, readonly options: Record<string, unknown> = {}) {}

  async ouvrir(): Promise<Page> {
    const forme = this.moteur === 'webkit'
      ? { ...devices['iPad Pro 11'] }
      : { viewport: { width: 800, height: 1280 }, hasTouch: true, deviceScaleFactor: 1 }
    delete (forme as Record<string, unknown>).defaultBrowserType
    this.contexte = await (this.moteur === 'webkit' ? webkit : chromium).launchPersistentContext(this.profil, {
      ...forme, locale: 'fr-FR', acceptDownloads: true,
      ...(this.moteur === 'chromium'
        ? { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : {}),
      ...this.options,
    } as Parameters<typeof chromium.launchPersistentContext>[1])
    const page = this.contexte.pages()[0] ?? (await this.contexte.newPage())
    this.surveiller(page)
    return page
  }
  surveiller(page: Page) {
    page.on('pageerror', (e) => this.erreurs.push(`page: ${e.message}`))
    page.on('console', (m) => { if (m.type() === 'error') this.erreurs.push(`console: ${m.text()}`) })
  }
  async fermer() { await this.contexte?.close().catch(() => undefined) }
}

type Outils = {
  moteur: 'chromium' | 'webkit'
  neufAppareil: (options?: Record<string, unknown>, moteur?: 'chromium' | 'webkit') => Promise<Appareil>
  neufServeur: (version?: string, prefixe?: string) => Promise<Serveur>
}

export const test = base.extend<Outils>({
  moteur: async ({}, use, info) => use(info.project.metadata.moteur),
  neufAppareil: async ({ moteur }, use) => {
    const ouverts: Appareil[] = []
    await use(async (options = {}, autre) => {
      const a = new Appareil(autre ?? moteur, await mkdtemp(join(tmpdir(), 'recette-profil-')), options)
      ouverts.push(a)
      return a
    })
    for (const a of ouverts) { await a.fermer(); await rm(a.profil, { recursive: true, force: true, maxRetries: 3 }) }
  },
  neufServeur: async ({}, use) => {
    const serveurs: Serveur[] = []
    await use(async (version = 'a', prefixe = '/') => {
      const s = new Serveur(versionDe(version), prefixe); await s.demarrer(); serveurs.push(s); return s
    })
    for (const s of serveurs) await s.arreter()
  },
})
export { expect }

/** Attend un précache complet : le service worker contrôle la page et tout son manifeste est en cache. */
export async function attendreInstallation(page: Page, attendus = 70) {
  // `expect.poll` et non `waitForFunction` : celui-ci prend la promesse elle-même pour un « oui »
  await expect.poll(() => page.evaluate(async () => {
    if (!navigator.serviceWorker?.controller) return 0
    let total = 0
    for (const nom of await caches.keys()) total += (await (await caches.open(nom)).keys()).length
    return total
  }).catch(() => 0), { timeout: 30_000 }).toBeGreaterThanOrEqual(attendus)
}

/** Le nom haché du script principal : il dit sans ambiguïté quelle version est à l'écran. */
export const versionAffichee = (page: Page) =>
  page.evaluate(() => document.querySelector<HTMLScriptElement>('script[type=module][src*="assets/"]')!.src.split('/').pop()!)
export const versionConstruite = (version: string) =>
  /assets\/(index-[^"]+\.js)/.exec(readFileSync(join(versionDe(version), 'index.html'), 'utf8'))![1]!

/** Écrit la configuration enregistrée, pour préparer un état sans repayer trois secondes d'appui. */
export async function modifierConfiguration(page: Page, corps: string) {
  await page.evaluate(async (corps) => {
    const base = await new Promise<IDBDatabase>((ok, ko) => {
      const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error)
    })
    await new Promise<void>((ok, ko) => {
      const t = base.transaction('config', 'readwrite'); const m = t.objectStore('config')
      const l = m.get('configuration')
      l.onsuccess = () => { const c = l.result; new Function('c', corps)(c); m.put(c, 'configuration') }
      t.oncomplete = () => ok(); t.onerror = () => ko(t.error)
    })
    base.close()
  }, corps)
}

/** Tout le dépôt, médias compris en empreinte SHA-256 : la comparaison octet par octet. */
export async function depotComplet(page: Page) {
  return page.evaluate(async () => {
    const base = await new Promise<IDBDatabase>((ok, ko) => {
      const r = indexedDB.open('mes-mots'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error)
    })
    const tout = (magasin: string) => new Promise<[string, unknown][]>((ok, ko) => {
      const m = base.transaction(magasin).objectStore(magasin); const cles = m.getAllKeys(); const vals = m.getAll()
      vals.onsuccess = () => ok(cles.result.map((c, i) => [String(c), vals.result[i]])); vals.onerror = () => ko(vals.error)
    })
    const empreinte = async (b: Blob) => {
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))
      return `${b.size}:${[...h].map((x) => x.toString(16).padStart(2, '0')).join('')}`
    }
    const medias = async (m: string) => {
      const r: Record<string, string> = {}
      for (const [c, b] of await tout(m)) r[c] = await empreinte(b as Blob)
      return r
    }
    const config = Object.fromEntries(await tout('config')) as Record<string, any>
    const sortie = { configuration: config.configuration, images: await medias('images'), sons: await medias('sons') }
    base.close()
    return sortie
  })
}

/** Position de chaque mot, masqué ou non : c'est l'invariant du projet. */
export function positions(configuration: any): Record<string, string> {
  const p: Record<string, string> = {}
  for (const [ic, c] of configuration.contextes.entries())
    for (const [ip, page] of c.pages.entries())
      page.grid.order.forEach((l: (string | null)[], y: number) =>
        l.forEach((id, x) => { if (id) p[`${c.id}/${page.id}/${id}`] = `${ic}.${ip} ligne ${y} colonne ${x}` }))
  configuration.barre.grid.order[0].forEach((id: string | null, x: number) => { if (id) p[`barre/${id}`] = `colonne ${x}` })
  return p
}
