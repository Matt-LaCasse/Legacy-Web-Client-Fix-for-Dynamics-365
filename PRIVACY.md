# Privacy Policy: Legacy Web Client Fix for Dynamics 365

_Effective date: December 16, 2026_

Legacy Web Client Fix for Dynamics 365 ("the extension") is a browser extension for
Google Chrome and Microsoft Edge. It restores legacy Dynamics 365 and
Dataverse Web Client features, such as the classic workflow designer, that
stopped working when browsers removed XSLT.

## What the extension collects

Nothing. The extension does not collect, store, transmit, sell or share any
personal information, browsing history, Dynamics 365 data or usage analytics.

## How it works on your pages

The extension runs only on Microsoft Dynamics 365 online hosts
(`*.crm.dynamics.com`, the regional `*.crmN.dynamics.com` hosts,
`*.crm.microsoftdynamics.us`, `*.crm.appsplatform.us` and
`*.crm.dynamics.cn`). It does not run on any other website.

On those pages it provides an XSLT engine that runs entirely inside your
browser. Any data it processes, such as field lists and stylesheets from your
Dynamics org, stays in that browser tab and is used only to draw the page, as
the browser's built-in XSLT did. When a stylesheet refers to another
stylesheet, the extension loads it from the same Dynamics org. It makes no
other network requests and sends nothing to the developer or any third party.

## What the extension stores

One setting, kept in your browser's local extension storage: whether debug
logging is turned on. This setting is not synced and never leaves your
device. Debug messages, if you turn them on, appear only in your browser's
developer console.

## Permissions

- `storage`: to remember the debug-logging setting described above.
- Content scripts on the Dynamics 365 hosts listed above, to provide the XSLT
  engine those pages need.

## Third-party code

The extension bundles the open-source XSLT polyfill
(https://github.com/mfreed7/xslt_polyfill, BSD 3-Clause license), which
includes libxslt and libxml2 compiled to WebAssembly. It is packaged inside
the extension and does not contact any server.

## Changes to this policy

If this policy changes, the updated version will be published at this
address with a new effective date.

## Contact

Questions about this policy: [CONTACT EMAIL OR URL]
