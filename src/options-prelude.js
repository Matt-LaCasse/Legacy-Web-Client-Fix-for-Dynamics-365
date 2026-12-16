// Settings for the XSLT polyfill, which shares this function scope.
// - xsltUsePolyfillOnlyIfNeeded: stay dormant while the browser still has
//   native XSLT (e.g. the XSLTEnabled policy is on), so nothing changes there.
// - xsltDontAutoloadXmlDocs: XML documents are handled by xml-documents.js.
// - xsltPolyfillQuiet: no console banner on every page.
const xsltPolyfillOptions = {
  xsltUsePolyfillOnlyIfNeeded: true,
  xsltDontAutoloadXmlDocs: true,
  xsltPolyfillQuiet: true,
};

// Hooks for the build-time patches that scripts/build.mjs applies to the
// polyfill. See that file for what each one changes and why.

// Set by dynamics-patches.js while transformToFragment() runs with an XML
// (not HTML) owner document, as the Web Client's Mscrm.XslProcessor does.
// Native XSLT then parses XML output as plain XML; the polyfill would put
// it in the XHTML namespace and lowercase its attribute names.
let cwefFragmentOwnerIsXml = false;

// The Web Client's stylesheets use lang="$languageName" on xsl:sort (a
// literal, not a variable). The polyfill passes that to localeCompare(),
// which throws on an invalid locale, so every comparison returned 0 and
// lists came out unsorted. Native XSLT fell back to the default locale.
function cwefSafeSortLocale(lang) {
  if (lang === undefined) return undefined;
  try {
    return Intl.Collator.supportedLocalesOf([lang]).length ? lang : undefined;
  } catch {
    return undefined;
  }
}
