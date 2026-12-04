import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Ruta base donde se publica la app. En GitHub Pages es "/<nombre-del-repo>/";
 * el workflow de despliegue la entrega en la variable BASE_PATH.
 */
const basePath = normalizeBasePath(process.env.BASE_PATH ?? '/')

const { version: appVersion } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

/**
 * Política de seguridad de contenido (CSP). La app no carga nada externo:
 * todo (scripts, estilos, imágenes) sale del mismo origen y no se permiten
 * scripts ni estilos en línea, lo que bloquea la inyección de código (XSS).
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

/** Inserta la CSP solo en el build: el servidor de desarrollo de Vite usa scripts en línea. */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'libre-de-deudas:content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
          injectTo: 'head-prepend',
        },
      ],
    },
  }
}

function normalizeBasePath(value: string): string {
  if (!/^\/[A-Za-z0-9._\-/]*$/.test(value)) {
    throw new Error(`BASE_PATH inválido: "${value}". Debe empezar con "/" y contener solo letras, números, ".", "_", "-" o "/".`)
  }
  return value.endsWith('/') ? value : `${value}/`
}

export default defineConfig({
  base: basePath,
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Libre de Deudas',
        short_name: 'Libre',
        description: 'Ordena tus deudas, arma un plan de pago y no se te pase ningún vencimiento.',
        lang: 'es-CL',
        dir: 'ltr',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f4f6f8',
        theme_color: '#0f766e',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        cleanupOutdatedCaches: true,
        // La versión nueva se activa apenas se descarga, sin esperar a que se
        // cierren todas las ventanas; se ve al volver a abrir la app.
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  build: {
    sourcemap: false,
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    restoreMocks: true,
  },
})
