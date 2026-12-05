import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

// Layer boundaries (see Docs/Structure.md). Each entry: the files of a layer and what they may not
// import, with a message saying what to do instead.
const no = (group, message) => ({ group, message })

const REACT = no(['react', 'react-dom', 'react/*', '@mui/*', '@emotion/*'], 'Only State and Pages use React and MUI.')
const LITEGRAPH = no(['litegraph.js', 'litegraph.js/*'], 'Only Adapters/Litegraph uses litegraph. Go through GraphEnginePort.')
const ADAPTERS = no(['**/Adapters/**'], 'Adapters are built only in main.tsx. Use a port from Services/Ports.')
const SERVICES = no(['**/Services/**'], 'Pages read and change data through the hooks in State.')
const STATE = no(['**/State/**'], 'Only Pages use the hooks in State.')
const PAGES = no(['**/Pages/**'], 'Nothing imports Pages but main.tsx.')
const CORE = no(['**/Core/**'], 'Core is pure domain logic; this layer may not depend on it.')
const SCHEMA_INSIDE = no(['**/Schema/*'], 'Import from the Schema index ("../Schema"), not a file inside it.')
const STYLED = no(['@emotion/styled', '@mui/material/styles/styled'], 'Use MUI components with sx and theme tokens.')

const LAYERS = [
  { files: ['src/Pages/**'], groups: [SERVICES, ADAPTERS, LITEGRAPH, SCHEMA_INSIDE, STYLED] },
  { files: ['src/State/**'], groups: [ADAPTERS, PAGES, LITEGRAPH, SCHEMA_INSIDE, no(['@mui/*'], 'State has no UI.')] },
  { files: ['src/Services/**'], groups: [REACT, LITEGRAPH, ADAPTERS, STATE, PAGES, SCHEMA_INSIDE] },
  { files: ['src/Core/**'], groups: [REACT, LITEGRAPH, ADAPTERS, STATE, PAGES, SERVICES, SCHEMA_INSIDE] },
  { files: ['src/Schema/**'], groups: [REACT, LITEGRAPH, ADAPTERS, STATE, PAGES, SERVICES, CORE] },
  {
    files: ['src/Adapters/**'],
    groups: [
      REACT, STATE, PAGES, CORE, SCHEMA_INSIDE,
      no(['**/Services/*', '!**/Services/Ports'], 'Adapters implement ports; import only from Services/Ports.'),
    ],
  },
  {
    files: ['src/Util/**'],
    groups: [REACT, LITEGRAPH, ADAPTERS, STATE, PAGES, SERVICES, CORE, no(['**/Schema', '**/Schema/**'], 'Util is domain-free.')],
  },
]

const HOST_GLOBALS = ['dcs', 'trc', 'dcsBios', 'appWindow', 'chrome'].map((property) => ({
  object: 'window',
  property,
  message: 'Only Adapters/WebView talks to the host. Use HostPort.',
}))

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  ...LAYERS.map(({ files, groups }) => ({
    files,
    rules: { 'no-restricted-imports': ['error', { patterns: groups }] },
  })),
  {
    files: ['src/**'],
    ignores: ['src/Adapters/WebView/**'],
    rules: { 'no-restricted-properties': ['error', ...HOST_GLOBALS] },
  },
  {
    files: ['src/Pages/**'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: 'Literal[value=/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
          message: 'No hex colours in pages: use a theme colour ("text.secondary", "surface.panel") or alpha(theme.palette…).' },
        { selector: 'Literal[value=/^rgba?\\(/]',
          message: 'No rgb() colours in pages: use a theme colour or alpha(theme.palette…).' },
        { selector: "Property[key.name='fontSize']",
          message: 'Use a Typography variant (body2, caption, mono, …) instead of a font size.' },
        { selector: "JSXAttribute[name.name='style']",
          message: 'Use sx with theme tokens instead of inline style.' },
      ],
    },
  },
])
