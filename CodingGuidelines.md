# React / TypeScript guidelines

> **In force since 12 November 2026.** NodePDF follows it (see its `Docs/Structure.md`); other modules move to it as they are touched. Where this and `.temp/NewProjectGuide.md` disagree, this wins.

Three ideas carry everything else:

1. **Code lives in layers.** Dependencies point one way. Boundaries are eslint rules.
2. **Every layer has one kind of test**, and that test speaks only its own layer's vocabulary.
3. **A change is safe when the tests above it pass unchanged.**

---

## 1. Layers

| Layer | Holds | May import | Never |
|---|---|---|---|
| **Pages** | React components, layouts, navigation | State, Navigation, Schema types, UI library (NdxUiLib, §5), Util. Core only for read-only display helpers | Services, Adapters. Edits outside a hook |
| **State** | Hooks and providers over services | Services, Core, Schema, Util | Adapters, components |
| **Services** | Orchestration: order, progress, cancel, persistence. Defines **ports** (`Services/Ports/*.ts`, interfaces) | Core, Schema, its own ports, Util | A concrete adapter. React. A branch on domain data (that is Core) |
| **Core** | Pure functions over plain data: edits, rules, evaluation | Schema, Util, libraries | React, Services, Adapters. Hidden time or randomness |
| **Schema** | zod schemas per version, `Latest.ts`, factories, migrations, decode/encode | zod, fp-ts, Util | Anything else |
| **Adapters** | Classes implementing the ports: storage, HTTP, files, telemetry transport. Decode and migrate on read, encode on write | Schema (incl. Migrations, the only place), port types, SDKs | Core logic, React, Services |
| **Util & libraries** | Domain-free code: formatting, vectors, binary, NdxPdf, canvas and graph engines | Nothing from the app | Schema or Core types |

Rules:

- **Pages edit through hooks.** A page may call a Core function that returns something to display. It never calls one that changes data and then saves.
- **Services call ports, never adapters.** A port is a TypeScript interface in `Services/Ports`, one per concern (`ProjectPort`, `FilePort`, `ReportPort`). Adapters `implement` it and import it as a type only.
- **Adapters are instances**, constructed once at the module root and handed to services through a provider. No static classes, no module-level singletons for IO.
- **Services decide nothing.** An `if` on domain data moves to Core.
- **Util is domain-free, or it is not Util.** Classes are fine in Util and libraries; Core is functions only, except engines.
- **A boundary becomes an eslint `no-restricted-imports` rule the day it is decided**, with a message that says what to do instead.
- **Durable state goes through Services.** Camera, hover, selection and drafts may live in a component or an engine instance.

## 2. Folder structure

Shown for a module called NodePDF. Names in angle brackets are placeholders.

```
src/
  App/
    NodePDF/
      NodePDF.tsx                   routes + composition root: new adapters → services → providers
      Schema/
        index.ts                    the only file other layers import from Schema
        Latest.ts                   export type Project = ProjectV7, …
        Factories.ts                CreateProject(), CreateValidator(type), …
        Codec.ts                    DecodeProject(), EncodeProject(): the edge between stored JSON and Latest types
        Codec.test.ts               round trip of the latest version
        Versions/
          Project.ts                ProjectSchemaV0 … ProjectSchemaV7, frozen once released
          Validator.ts
          Report.ts
        Migrations/
          MigrateProject.ts         V6 → V7, pure; chained by AttemptProjectMigration()
          MigrateValidator.ts
          Migrations.test.ts        decodes every file in Fixtures/ to the latest type
        Fixtures/
          project-v0.json           one stored project per released version, never edited
          …
          project-v7.json
      Core/
        Extracts/
          ExtractText.ts            one pure function (or a few related ones) per file
          ExtractText.test.ts       its unit test, beside it
          AreaText.ts
          AreaText.test.ts
        Validators/
          EvaluateValidator.ts
          EvaluateValidator.test.ts
          CheckDateFormat.ts
        Reports/
          RunManager.ts             the one class-like thing in Core: a run queue with its IO injected
          RunManager.test.ts        with fake deps
      Services/
        Ports/
          ProjectPort.ts            export interface ProjectPort { List; Get; Save; Delete; Subscribe }
          ProjectPort.contract.ts   the contract suite, exported as a function; every adapter runs it
          FilePort.ts
          FilePort.contract.ts
          ReportPort.ts
        Projects.ts                 UpdateProject(), MoveProjectTo(): read, apply Core edit, save
        Projects.test.ts            real Core + Schema, in-memory adapters
        RunReport.ts                load files → evaluate → save, with progress and abort
        RunReport.test.ts
        ProjectBundle.ts            import and export
        ProjectBundle.test.ts
        Telemetry.ts
        Telemetry.test.ts           the marker-leak test
      Adapters/
        InMemory/
          InMemoryProjectAdapter.ts implements ProjectPort over a Map, plus emit(change); only tests may import this folder
          InMemoryProjectAdapter.test.ts   runs ProjectPort.contract
          InMemoryFileAdapter.ts
        Local/
          LocalProjectAdapter.ts    class LocalProjectAdapter implements ProjectPort (localforage)
          LocalProjectAdapter.test.ts      runs the same contract suite
          LocalFileAdapter.ts
        Cloud/
          CloudProjectAdapter.ts    same port over HTTPS + websocket
          CloudProjectAdapter.test.ts      contract suite against a local fake server
        BundleFileAdapter.ts        reads an uploaded .json, decodes, migrates
      State/
        ServicesProvider.tsx        context that hands the services to hooks
        ProjectContext.tsx
        useProjects.ts
        useProjects.test.tsx        renderHook over the real service and an in-memory adapter (jsdom)
        useReportRuns.ts
      Navigation/
        paths.ts                    the only place URLs are written
        navTree.ts
      Layouts/
        StartLayout.tsx
        ProjectLayout.tsx
      Pages/
        Start/
          StartPage.tsx             one component per file, file named after it
          ProjectCard.tsx
        Validators/
          ValidatorsPage.tsx        pages have no co-located test; Playwright covers them
          ValidatorRow.tsx
          ValidatorRow.test.tsx     React Testing Library (jsdom), for widgets with behaviour
        Common/                     widgets shared by this module's pages
          Canvas/                   React binding for the canvas engine
      Docs/
        README.md                   why the module exists, direction, table of docs
        Structure.md                this layout and the eslint rules
        Schemas.md
        Decisions.md                dated log: Decision / Why / Consequence
        Roadmap.md
        Validators.md               one doc per area
  Util/
    Vector.ts                       domain-free: no app imports
    Vector.test.ts
    Format.ts
    Binary.ts
  Lib/
    NdxPdf/
      index.ts                      the only entry point; pdf.js is imported only inside
      Testing/
        BuildPdf.ts                 builds a small PDF from content streams; exported for tests in any runner
      Docs/
e2e/
  nodepdf/
    StartPage.spec.ts               Playwright, one spec per user journey
    Reports.spec.ts
    helpers/
  helpers/
vitest.setup.ts                     the pdf.js polyfills
vitest.config.ts                    include: src/**/*.test.{ts,tsx}
playwright.config.ts                testDir: ./e2e
tsconfig.app.json                   excludes **/*.test.*
tsconfig.test.json                  includes them, so tests are type-checked too
shared/
  TestPDFs/                         sample files used by more than one module
```

Placement rules:

- **A Vitest test sits beside the file it tests**, same name plus `.test.ts` or `.test.tsx`. The layer's eslint rules then apply to the test too: a Core test cannot import a service, a service test cannot import a real adapter.
- **One eslint override:** files matching `*.test.*` may import `Adapters/InMemory`. Nothing else may.
- **Playwright specs live in `e2e/`**, outside `src`, one per user journey. They are not tied to a source file.
- **Frozen fixtures live in `Schema/Fixtures`.** `shared/` holds only data used by more than one module.
- **No `Node/Test` folder.** Setup and config files sit at the app root.

- Outside `Schema/`, import `@app/<Module>/Schema`, never a `Versions/*` or `Migrations/*` file.
- Libraries through their entry point. The library's own dependency (pdf.js) is imported only inside the library.
- A module never imports another module.

## 3. Testing

| Layer | Test | Runs real | Replaced | Speaks in | Where |
|---|---|---|---|---|---|
| Schema | round trip + frozen fixtures | Schema | – | stored files | `Schema/Codec.test.ts`, `Schema/Migrations/Migrations.test.ts`, `Schema/Fixtures/` |
| Core | unit | Core, Schema | – | arguments, return values | beside the file: `Core/<Area>/<File>.test.ts` |
| Services | service test | Services, Core, Schema | in-memory adapters | domain operations | beside the file: `Services/<Operation>.test.ts` |
| Adapters | contract suite | the adapter, Schema | scratch backend | port calls | suite in `Services/Ports/<Port>.contract.ts`; runner beside each adapter |
| State | hook test (RTL `renderHook`) | hooks, Services, Core, Schema | in-memory adapters | hook values | beside the hook: `State/<useX>.test.tsx` |
| Widgets | component test (RTL) | the widget, providers, Services, Core, Schema | in-memory adapters | roles and names | beside the widget: `Pages/<Area>/<Widget>.test.tsx` |
| Pages | E2E (Playwright) | everything | seeded storage | roles and names | `e2e/<module>/<Journey>.spec.ts` |

Rules:

- **One vocabulary per test.** A service test that names a Core function, or a component test that reads storage, is in the wrong layer.
- **No module mocks.** If a test wants `vi.mock`, the thing it wants to mock is an adapter. Use the in-memory one.
- **Not everything needs every row.** Core: always. Services: when it orchestrates more than one call. Widgets: when it has behaviour of its own. E2E: per user journey, not per feature. Every behaviour: at least two tests at different distances.
- **Frozen fixtures.** One stored file per released schema version in `Schema/Fixtures`, never edited. The migration test loads all of them. A new version adds a file.
- **The in-memory adapter is a real implementation** of the port, in `Adapters/InMemory`, with a public `emit(change)` for tests. It runs the same contract suite as the real one. Only test files may import it.
- **A pull request says which test rows changed.** One row rewritten and the rest green is the normal case. Every row rewritten is a behaviour change and the description says so.

### Component tests (React Testing Library)

- **Test widgets, not pages.** Inline editors, tables, dialogs, forms, block editors, anything in `Pages/Common`. Pages, routing and the canvas stay in Playwright.
- **Render inside the real providers over in-memory adapters.** Assert on the screen and, where it matters, on the port.
- **Locate as Playwright does:** `getByRole`, `getByLabelText`, then `getByTestId`. Never class names or component internals.
- **Opt a file into jsdom** with `// @vitest-environment jsdom` at the top. The rest of the suite stays in Node.
- Use `userEvent`, not `fireEvent`. Use `findBy*` for anything after an await.

```tsx
// @vitest-environment jsdom
const ports = { projects: new InMemoryProjectAdapter([project]) };
render(
  <ModuleServices ports={ports}>
    <ProjectProvider projectId={project.uuid}>
      <ValidatorRow validatorId={id} />
    </ProjectProvider>
  </ModuleServices>,
);
await user.click(screen.getByRole("button", { name: "Edit" }));
await user.type(screen.getByLabelText("Name"), "Title block date");
await user.click(screen.getByRole("button", { name: "Save" }));
expect(await screen.findByRole("cell", { name: "Title block date" })).toBeVisible();
expect((await ports.projects.Get(project.uuid))?.validators[0].name).toBe("Title block date");
```

### E2E (Playwright)

- One spec per user journey, named after it. Every test creates its own data.
- Role and accessible name first; `exact: true` when names are prefixes of each other. `data-testid` only where there is no role.
- Storage is seeded by the test, never read by it.
- While editing UI, run the one spec: `npx playwright test e2e/nodepdf/Reports.spec.ts`.

### A change is done when

`tsc -b` (app and tests), `npm run lint`, `npm test`, and the E2E spec(s) for the area pass, and the tests above the change were not edited.

## 4. Code

**Size**

- A file is one responsibility, named after it. **Aim under 200 lines; split at 300.** Exceptions need a comment at the top saying why.
- A function fits on a screen: **under ~40 lines**. A component **under ~150 lines**; above that, extract a hook or a child component.
- Folders are plural nouns. `index.ts` only for public entry points.

**TypeScript**

- Strict. `import type`. No `any`; `unknown` and narrow.
- Functions over classes. Classes only for engines, adapters and the odd value type in Util.
- Plain data in, plain data out. Updates return a new object. No wrapper classes around schema data.
- Expected failures are values: `Either<string, T>`. Throw only for programming errors.
- Every entity has a `uuid` and a `version` literal. A released schema version is frozen.

**Naming**

- Exported functions in Core, Services, Schema: `PascalCase` (`CreateExtract`, `DecodeProject`). Locals and private helpers: `camelCase`. Hooks: `useX`. Components: `PascalCase`, default export, one per file, file named after it. Constants: `UPPER_CASE`. Ports: `<Thing>Port`. Adapters: `<Backend><Thing>Adapter`.

**React**

- A hook returns `undefined` while loading. Never a fake empty value.
- Async work that can be abandoned takes an `AbortSignal` or checks an `active` flag in cleanup.
- Every control has a role and an accessible name. Every table an `aria-label`. Every image an `alt`.
- No business logic in components. If a component has an `if` on domain data that is not about rendering, it belongs in Core or a hook.

**Comments and style**

- A short comment at the top of a file: what it is for and what it deliberately does not do. One line on each exported function. Inline comments say why, not what.
- 2 spaces, double quotes, semicolons, trailing commas, ~120 columns. Imports grouped: framework, libraries, aliases, relative.
- User-facing text uses plain words (not "workbook", not "glyph"). Buttons are verbs. Demo data uses generic names.

**Docs**

- Read `Docs/` and `Decisions.md` before changing an area; update them in the same change. A non-obvious choice gets a dated Decisions entry: *Decision / Why / Consequence*.

## 5. UI: NdxUiLib and the UI kit

Every screen is built with **NdxUiLib** (`@ndxuilib` in astrea-vite, `@nodehex/ndxuilib` in other workspace packages): the Nodehex theme, the shared components, and the **Nodehex UI kit**. The kit lives in NdxUiLib's Storybook (`npm run storybook` at the repository root; also published, see `NdxUiLib/Docs/Storybook.md`).

- **Look before you build.** Read **Kit › Overview** (the rules), **Kit › Patterns**, and the closest **Kit › Page templates** page before designing a screen. Then check **Components** for what already exists.
- **Use the library's components.** `PageFrame`, `PageHeader`, `Section`, `NavItem` / `NavGroup`, `StatusBadge`, `QualityBar`, `PropertyList`, `EmptyState`, `ConfirmDialog`, `DataExplorer` and the rest come before a hand-made version. Anything not in the library is plain MUI with the Nodehex theme.
- **Tokens, not values.** Colours from the theme palette, `surfaceColors` and `statusColors`; text with the type variants (`label`, `data`, `meta`, `micro`, `h5`, …); spacing from the 8 px scale; icon sizes from `ICON_SIZES`. No hex colours, `fontSize` or numeric `borderRadius` in app code (astrea-vite's eslint errors on them).
- **Density per region.** Wrap a region in `<Density value="compact | regular | comfortable">` (or `Section density`) instead of sizing single controls.
- **Shared means library.** A component two modules need, or one with nothing app-specific in it, moves into NdxUiLib (`NdxUiLib/Docs/Components.md`). Keep a thin wrapper in the app if it needs app words or a test id.
- **Changing the kit is a proposal.** A new token, component or pattern is drawn as a story under **Proposals** with the real theme (`Proposals › How to propose`), reviewed in a pull request, then built into the library with a decision in `NdxUiLib/Docs/Decisions.md`. Don't change the kit's look in one screen.
- The library never imports an app, a router or `fp-ts` (its own eslint rules). Apps import it only through its entry points, never `NdxUiLib/src/...` by path.

## 6. Pull request checklist

- [ ] Which test rows changed, and why if more than one
- [ ] Tests above the change pass unedited
- [ ] New stored field: default or migration, plus a fixture if the previous version is released
- [ ] New boundary: eslint rule with a message
- [ ] New service operation: service test with in-memory adapters
- [ ] New widget with behaviour: component test
- [ ] New control: role and accessible name
- [ ] New UI: NdxUiLib components and tokens, following the kit's patterns; anything new for the kit went through a proposal
- [ ] No file over 300 lines without a reason at the top
- [ ] Area doc and Decisions updated
