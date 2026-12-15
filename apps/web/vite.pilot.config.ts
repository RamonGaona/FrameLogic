import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, normalizePath } from 'vite'

const cadModules = /\/(?:src\/(?:features\/bim|cad)\/|packages\/(?:bim|geometry-engine)\/|node_modules\/(?:@framelogic\/(?:bim-core|geometry)|@thatopen\/|@sunbox\/|three(?:\/|$)|web-ifc(?:\/|$)|dwgdxf(?:\/|$)|opencascade\.js(?:\/|$)))/
const cadEntries = /\/apps\/web\/src\/(?:main\.tsx|App\.tsx|App\.css|index\.css)$/

export default defineConfig({
  root: fileURLToPath(new URL('./platform/', import.meta.url)),
  publicDir: false,
  // Vite builds worker graphs separately, including inline and shared workers.
  worker: {
    plugins: () => [{
      name: 'pilot-no-workers',
      buildStart() {
        this.error('El artefacto del piloto no admite compilaciones de workers.')
      },
    }],
  },
  plugins: [
    react(),
    {
      name: 'pilot-platform-only',
      apply: 'build',
      generateBundle() {
        for (const moduleId of this.getModuleIds()) {
          const path = normalizePath(moduleId).split('?')[0]
          if (cadModules.test(path) || cadEntries.test(path)) {
            this.error('El artefacto del piloto importa un módulo del CAD: ' + path)
          }
        }
      },
    },
  ],
})
