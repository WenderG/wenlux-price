import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string }

/**
 * O app é 100% local: não carrega scripts, fontes nem imagens externas e nunca faz requisições
 * de rede. Por isso a política pode ser bem restritiva. `style-src 'unsafe-inline'` é necessário
 * apenas porque React/Recharts aplicam estilos inline via atributo `style`.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

/** Cabeçalhos HTTP reais (não dá para definir frame-ancestors por <meta>). Valem no `vite preview`. */
const SECURITY_HEADERS = {
  'Content-Security-Policy': `${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'`,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
}

/** Injeta a CSP também como <meta> no HTML de produção (só no build: o modo dev precisa de scripts inline do HMR). */
function cspMeta(): Plugin {
  return {
    name: 'wenlux-csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`,
      ),
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), cspMeta()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  preview: { headers: SECURITY_HEADERS },
})
