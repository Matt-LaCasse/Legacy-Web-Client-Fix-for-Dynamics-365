# Legacy Web Client Fix for Dynamics 365

A Chrome and Edge extension (Manifest V3) that brings XSLT back to the legacy
Web Client pages of Dynamics 365 and Dataverse, so the classic workflow
designer works again. That includes the **Select Fields** dialog of a
*Record fields change* trigger, which renders blank without XSLT.

It doesn't need the `XSLTEnabled` browser policy or admin rights.

## How the workflow designer uses XSLT

Findings from a live org (version 113531484):

- The **Select** button next to *Record fields change* calls
  `ChooseAttributes()`, which opens `/Tools/ViewEditor/Dialogs/AddColumns.aspx`.
- That dialog's `fieldlist.js` loads `/Tools/FormEditor/fields.xsl`
  synchronously and renders the field list through `Mscrm.XslTemplate`
  (in `/_common/global.ashx`).
- `Mscrm.XslTemplate.createProcessor()` uses `Mscrm.XslProcessor` only
  `if (window.XSLTProcessor)`. Otherwise it falls back to the Internet
  Explorer ActiveX processor, which can't work in Chrome or Edge. With
  `XSLTProcessor` back, the normal path runs again.
- `fields.xsl` uses `xsl:output method="html"`, `version="2.0"`, EXSLT
  `node-set()` and `xsl:sort lang="$languageName"`. It has no
  `xsl:include`, `xsl:import` or `document()`.

`test/site/add-columns.html` reproduces this path with a stylesheet written
for the test.

## Why the pages break

The legacy Web Client builds parts of its UI in the browser with XSLT. It
loads an XML document and an XSL stylesheet, then calls the browser's
`XSLTProcessor`. Chrome and Edge have removed `XSLTProcessor` and
`<?xml-stylesheet?>` processing (Microsoft issue 6841226), so these calls now
fail and those parts of the page stay blank.

## What the extension does

Before any Dynamics script runs, it injects a script into every Dynamics page
and frame, including script-created `about:blank` dialog frames. The script:

1. **Puts `XSLTProcessor` back**, using the [XSLT polyfill](https://github.com/mfreed7/xslt_polyfill)
   (BSD 3-Clause). That's libxslt and libxml2 compiled to WebAssembly, the same
   XSLT engine Chrome used to ship, so transforms come out the way they did
   before. The engine compiles only the first time a page actually uses XSLT.
2. **Supports `xsl:include` and `xsl:import` in synchronous calls.** The
   polyfill can't load referenced stylesheets during a synchronous transform,
   and the Web Client only makes synchronous calls. The extension loads those
   stylesheets with a synchronous same-origin request and merges them into
   one stylesheet. It keeps import precedence: imported templates get lower
   priorities, and definitions that the importing sheet overrides are dropped.
   `xsl:apply-imports` can't be reproduced exactly; the console warns when a
   stylesheet uses it.
3. **Fixes two places where the polyfill differs from Chrome's old XSLT** in
   ways that break the Web Client. `scripts/build.mjs` patches the polyfill
   at build time and stops the build if a polyfill update moves the code:
   - The Web Client's stylesheets sort with `lang="$languageName"`, which is
     a literal string, not a variable. The polyfill passes it to
     `localeCompare`, which throws, so lists came out unsorted with a console
     error for every comparison. Native XSLT used the default locale, and so
     does the patched polyfill.
   - The Web Client calls `transformToFragment(input, input)` with an XML
     document as the owner. For XML output, native XSLT returned plain XML.
     The polyfill put it in the XHTML namespace and lowercased attribute
     names (`fieldName` became `fieldname`). It now keeps them as they are.
4. **Transforms raw XML documents** that carry an `<?xml-stylesheet?>`
   instruction, the way the browser used to.
5. **Logs failures** with the prefix `[Legacy Web Client Fix]`. You can
   turn on detailed logging on the settings page.

If a browser still has native XSLT, the extension does nothing there.

## Install

1. Add it from the [Chrome Web Store](https://chromewebstore.google.com/detail/legacy-web-client-fix-for/cpmdcemcgkahhcbllhbfafneaelnejbi).
   In Edge, choose **Allow extensions from other stores** first.
2. Reload any open Dynamics tabs.

To deploy it to an organization, add this value to the
`ExtensionInstallForcelist` policy in Chrome or Edge:

```
cpmdcemcgkahhcbllhbfafneaelnejbi;https://clients2.google.com/service/update2/crx
```

The extension runs automatically on Dynamics 365 online orgs:
`*.crm.dynamics.com`, the regional `*.crmN.dynamics.com` hosts, GCC High
(`*.crm.microsoftdynamics.us`), DoD (`*.crm.appsplatform.us`) and China
(`*.crm.dynamics.cn`). It doesn't run anywhere else; on-premises servers and
custom domains aren't supported.

## Check that it works

1. Open a classic workflow and add or edit a *Record fields change* trigger.
   Click **Select**. The field list should appear.
2. If something is still blank, press F12 on that window and filter the
   console by `Legacy Web Client Fix`. In the console, run
   `__legacyWebClientFix` to see what the current frame did: its mode,
   transform count, failures and last error. Select the dialog's frame in the
   DevTools context menu (top left of the console) first.
3. To log every transform, open the extension's settings, turn on
   **Log every XSLT transform to the console**, then reload the page.

## Develop

```
npm install      # playwright-core, for the tests only
npm run build    # rebuilds page/xslt-dynamics.js from src/ and vendor/
npm test         # end-to-end test in Chrome with XSLT disabled
```

To run your copy, open `chrome://extensions` or `edge://extensions`, turn on
**Developer mode**, click **Load unpacked** and select the folder that holds
`manifest.json`.

- `src/options-prelude.js`: settings for the polyfill.
- `src/xml-documents.js`: `<?xml-stylesheet?>` handling, adapted from
  [mfreed7/xslt_extension](https://github.com/mfreed7/xslt_extension).
- `src/dynamics-patches.js`: include/import support and diagnostics.
- `src/config-bridge.js`: passes the debug setting into the page.
- `vendor/xslt-polyfill/`: polyfill v1.0.39 (commit `414f998`) with its license.
- `page/`: the built scripts the manifest injects. They're committed so the
  folder loads unpacked without a build.
- `background.js`, `options/`: the settings page (debug logging) and the
  toolbar button that opens it.
- `test/site/`: a copy of the Web Client's `XSLTProcessor` wrapper
  (`add-columns.html`), a mock Select Fields dialog (synchronous XHR plus
  `XSLTProcessor`, with an import and an include), an `about:blank` iframe
  case, and an `<?xml-stylesheet?>` document.

`npm test` looks for Chrome in its default install location; set `CHROME_PATH`
to use another browser, such as Edge.

## Limits

- XSLT `document()` calls inside a synchronous transform can't load files
  (the polyfill limit described above). If a dialog needs this, the console
  shows a libxslt error and the extension will need a Dynamics-specific fix.
- The script is about 1.4 MB and is parsed in every Dynamics frame. The
  WebAssembly engine compiles only when a page uses XSLT.
- This is a stopgap until Microsoft ships modern replacements for these
  features.

## Licenses

The bundled polyfill and the adapted `src/xml-documents.js` are BSD 3-Clause.
See `vendor/xslt-polyfill/LICENSE` and `LICENSE-xslt_extension`, and keep
them with any copy you distribute.
