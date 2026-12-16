// Dynamics-specific additions, bundled after the XSLT polyfill in the same
// function scope (see scripts/build.mjs). Runs in the page's MAIN world at
// document_start, before any Dynamics script.
//
// What it adds on top of the polyfill:
//  1. Synchronous xsl:include / xsl:import. The polyfill's synchronous
//     XSLTProcessor methods can't fetch referenced stylesheets (its loader is
//     async), but the legacy Web Client calls XSLTProcessor synchronously. We
//     fetch referenced stylesheets with a synchronous same-origin request and
//     inline them before the polyfill sees the stylesheet.
//  2. Diagnostics: every failed transform is logged with a clear prefix, and
//     with debug on (extension settings) every transform is logged.
//     window.__legacyWebClientFix holds counters for quick checks.
(function legacyWebClientFixPatches() {
  const TAG = '[Legacy Web Client Fix]';
  const XSL_NS = 'http://www.w3.org/1999/XSL/Transform';
  const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';
  const MAX_DEPTH = 20;

  const status = {
    version: CWEF_VERSION,
    frame: String(location.href).slice(0, 200),
    mode: 'inactive',
    transforms: 0,
    failures: 0,
    stylesheetsInlined: 0,
    lastError: null,
  };
  let debug = false;
  try {
    Object.defineProperty(window, '__legacyWebClientFix', {
      value: status,
      configurable: true,
    });
  } catch {
    // Ignore: diagnostics only.
  }

  // The extension's isolated-world script sends settings as a JSON string
  // (objects don't cross worlds reliably).
  window.addEventListener('cwef-config', (event) => {
    try {
      const config = JSON.parse(event.detail);
      debug = !!config.debug;
      if (debug) {
        console.info(TAG, `Debug logging on in ${status.frame} (XSLT mode: ${status.mode}).`);
      }
    } catch {
      // Ignore malformed config.
    }
  });

  const Processor = window.XSLTProcessor;
  const proto = Processor && Processor.prototype;
  if (!window.xsltPolyfillInstalled || !proto || typeof proto.isPolyfill !== 'function') {
    // Native XSLT is still available (e.g. the XSLTEnabled policy is set), so
    // the polyfill stayed dormant. Nothing to do.
    status.mode = 'native';
    return;
  }
  status.mode = 'polyfill';

  // ---------------------------------------------------------------------
  // 1. Inline xsl:include and xsl:import synchronously.
  // ---------------------------------------------------------------------
  //
  // The stylesheet is flattened into one module. xsl:include is plain textual
  // inclusion. xsl:import is emulated: each module in the import tree gets a
  // precedence rank (XSLT 1.0 section 2.6.2: imports in order, then the
  // importing module), and lower-ranked content is adjusted so that it loses
  // the way imported content would:
  //  - match templates get an explicit priority lowered by 1000 per rank
  //    (union patterns are split so each alternative keeps its own default
  //    priority);
  //  - named templates and top-level variables/params defined again at a
  //    higher rank are dropped.
  // xsl:apply-imports has no flattened equivalent; it's logged when seen.

  const RANK_STEP = 1000;

  function isXsl(node, localName) {
    return node.nodeType === 1 && node.namespaceURI === XSL_NS && node.localName === localName;
  }

  function hasExternalReferences(root) {
    for (const child of root.children) {
      if (isXsl(child, 'include') || isXsl(child, 'import')) {
        return true;
      }
    }
    return false;
  }

  function fetchStylesheetSync(url) {
    if (url.protocol === 'data:' || url.origin !== location.origin) {
      throw new Error(`Refusing cross-origin stylesheet ${url.href}`);
    }
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url.href, false);
    xhr.send();
    if (xhr.status < 200 || xhr.status >= 300) {
      throw new Error(`HTTP ${xhr.status} loading ${url.href}`);
    }
    const doc = new DOMParser().parseFromString(xhr.responseText, 'application/xml');
    if (!doc.documentElement || doc.getElementsByTagName('parsererror').length) {
      throw new Error(`Could not parse stylesheet ${url.href}`);
    }
    status.stylesheetsInlined++;
    if (debug) console.debug(TAG, 'Loaded referenced stylesheet', url.href);
    return doc.documentElement;
  }

  // Walks one module of the import tree. Pushes {node, nsRoot, rank} entries
  // into `out` in precedence order (lowest first) and returns the module's rank.
  function collectModule(root, baseUrl, seen, depth, out, counter) {
    if (depth > MAX_DEPTH) throw new Error('Stylesheet references nested too deeply');
    const own = [];
    const imports = [];
    // Gathers the top-level content of `moduleRoot`, expanding includes in
    // place. Imports found in included modules belong to the including module.
    const gather = (moduleRoot, moduleUrl, moduleSeen) => {
      for (const child of Array.from(moduleRoot.childNodes)) {
        if (child.nodeType !== 1) continue;
        const href = child.getAttribute && child.getAttribute('href');
        if (isXsl(child, 'import') && href) {
          imports.push(new URL(href, moduleUrl));
        } else if (isXsl(child, 'include') && href) {
          const url = new URL(href, moduleUrl);
          const key = url.href.split('#')[0];
          if (moduleSeen.has(key)) throw new Error(`Circular stylesheet reference to ${key}`);
          gather(fetchStylesheetSync(url), url, new Set(moduleSeen).add(key));
        } else if (!isXsl(child, 'import') && !isXsl(child, 'include')) {
          own.push({ node: child, nsRoot: moduleRoot });
        }
      }
    };
    gather(root, baseUrl, seen);
    for (const url of imports) {
      const key = url.href.split('#')[0];
      if (seen.has(key)) throw new Error(`Circular stylesheet reference to ${key}`);
      collectModule(fetchStylesheetSync(url), url, new Set(seen).add(key), depth + 1, out, counter);
    }
    const rank = counter.next++;
    for (const entry of own) out.push({ ...entry, rank });
    return rank;
  }

  // Splits a pattern on top-level "|" (outside predicates, parens and quotes).
  function splitUnion(pattern) {
    const parts = [];
    let depthCount = 0;
    let quote = null;
    let start = 0;
    for (let i = 0; i < pattern.length; i++) {
      const c = pattern[i];
      if (quote) {
        if (c === quote) quote = null;
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === '[' || c === '(') {
        depthCount++;
      } else if (c === ']' || c === ')') {
        depthCount--;
      } else if (c === '|' && depthCount === 0) {
        parts.push(pattern.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(pattern.slice(start).trim());
    return parts.filter(Boolean);
  }

  // Default priority of a single (non-union) pattern, XSLT 1.0 section 5.5.
  function defaultPriority(pattern) {
    let p = pattern.trim();
    if (/[/[]/.test(p)) return 0.5;
    p = p.replace(/^(child|attribute)\s*::\s*/, '').replace(/^@\s*/, '');
    if (/^processing-instruction\s*\(\s*(['"]).*\1\s*\)$/.test(p)) return 0;
    if (/^(\*|node\s*\(\s*\)|text\s*\(\s*\)|comment\s*\(\s*\)|processing-instruction\s*\(\s*\))$/.test(p)) return -0.5;
    if (/^[\w.-]+:\*$/.test(p)) return -0.25;
    if (/^[\w.-]+(:[\w.-]+)?$/.test(p)) return 0;
    return 0.5;
  }

  function copyNamespaceDeclarations(fromRoot, target) {
    for (const attr of Array.from(fromRoot.attributes)) {
      if (attr.namespaceURI !== XMLNS_NS) continue;
      const prefix = attr.prefix === 'xmlns' ? attr.localName : null;
      if (target.lookupNamespaceURI(prefix) === null) {
        target.setAttributeNS(XMLNS_NS, attr.name, attr.value);
      }
    }
  }

  function mergePrefixList(fromRoot, toRoot, name) {
    const incoming = (fromRoot.getAttribute(name) || '').split(/\s+/).filter(Boolean);
    if (!incoming.length) return;
    const merged = new Set((toRoot.getAttribute(name) || '').split(/\s+/).filter(Boolean));
    for (const prefix of incoming) {
      if (prefix === '#default') {
        merged.add(prefix);
        continue;
      }
      const uri = fromRoot.lookupNamespaceURI(prefix);
      const existing = toRoot.lookupNamespaceURI(prefix);
      if (uri && existing === null) {
        toRoot.setAttributeNS(XMLNS_NS, `xmlns:${prefix}`, uri);
        merged.add(prefix);
      } else if (uri && existing === uri) {
        merged.add(prefix);
      }
      // A prefix bound to another URI on the main root is left out; it only
      // affects which namespace declarations appear in the output.
    }
    toRoot.setAttribute(name, Array.from(merged).join(' '));
  }

  function flattenStylesheet(stylesheet) {
    const sourceRoot = stylesheet.nodeType === 9 ? stylesheet.documentElement : stylesheet;
    if (!sourceRoot || !hasExternalReferences(sourceRoot)) {
      return stylesheet;
    }
    const base = stylesheetBaseUrl(stylesheet);
    const entries = [];
    const counter = { next: 0 };
    const mainRank = collectModule(sourceRoot, base, new Set([base.split('#')[0]]), 0, entries, counter);

    const doc = new DOMParser().parseFromString(
      new XMLSerializer().serializeToString(sourceRoot),
      'application/xml',
    );
    const root = doc.documentElement;
    root.replaceChildren();

    // Highest rank defining each named template / global variable or param.
    const winner = new Map();
    for (const { node, rank } of entries) {
      const name = node.getAttribute('name');
      if (!name) continue;
      let kind = null;
      if (isXsl(node, 'template')) kind = 'template';
      else if (isXsl(node, 'variable') || isXsl(node, 'param')) kind = 'variable';
      if (kind) {
        const key = `${kind} ${name}`;
        winner.set(key, Math.max(winner.get(key) ?? -Infinity, rank));
      }
    }

    let usesApplyImports = false;
    for (const { node, nsRoot, rank } of entries) {
      if (nsRoot !== sourceRoot) {
        mergePrefixList(nsRoot, root, 'exclude-result-prefixes');
        mergePrefixList(nsRoot, root, 'extension-element-prefixes');
      }
      const copy = doc.importNode(node, true);
      copyNamespaceDeclarations(nsRoot, copy);
      if (copy.getElementsByTagNameNS(XSL_NS, 'apply-imports').length) usesApplyImports = true;

      const name = copy.getAttribute('name');
      const isTemplate = isXsl(copy, 'template');
      const isVariable = isXsl(copy, 'variable') || isXsl(copy, 'param');
      if (name && (isTemplate || isVariable)) {
        const key = `${isTemplate ? 'template' : 'variable'} ${name}`;
        if (winner.get(key) > rank) {
          if (isVariable || !copy.hasAttribute('match')) continue;
          copy.removeAttribute('name');
        }
      }

      if (isTemplate && copy.hasAttribute('match') && rank < mainRank) {
        const offset = (rank - mainRank) * RANK_STEP;
        const explicit = copy.getAttribute('priority');
        const alternatives = explicit === null ? splitUnion(copy.getAttribute('match')) : [copy.getAttribute('match')];
        alternatives.forEach((alternative, i) => {
          const variant = i === alternatives.length - 1 ? copy : copy.cloneNode(true);
          if (variant !== copy) variant.removeAttribute('name');
          const basePriority = explicit === null ? defaultPriority(alternative) : Number(explicit);
          variant.setAttribute('match', alternative);
          variant.setAttribute('priority', String(basePriority + offset));
          root.append(variant);
        });
        continue;
      }
      root.append(copy);
    }
    if (usesApplyImports) {
      console.warn(TAG, 'This stylesheet uses xsl:apply-imports, which the flattened stylesheet can only approximate.');
    }
    return doc;
  }

  function stylesheetBaseUrl(stylesheet) {
    const doc = stylesheet.nodeType === 9 ? stylesheet : stylesheet.ownerDocument;
    const candidates = [doc && doc.URL, doc && doc.baseURI, document.baseURI, location.href];
    for (const candidate of candidates) {
      if (candidate && /^https?:/i.test(candidate)) return candidate;
    }
    return location.href;
  }

  const originalImport = proto.importStylesheet;
  proto.importStylesheet = function importStylesheet(stylesheet) {
    let prepared = stylesheet;
    try {
      prepared = flattenStylesheet(stylesheet);
    } catch (err) {
      status.lastError = String(err && err.message || err);
      console.warn(TAG, 'Could not inline xsl:include/xsl:import; the transform may fail.', err);
    }
    return originalImport.call(this, prepared);
  };

  // ---------------------------------------------------------------------
  // 2. Diagnostics around the transform methods.
  // ---------------------------------------------------------------------

  for (const name of ['transformToFragment', 'transformToDocument']) {
    const original = proto[name];
    if (typeof original !== 'function') continue;
    proto[name] = function (...args) {
      status.transforms++;
      const started = performance.now();
      if (name === 'transformToFragment') {
        const owner = args[1];
        cwefFragmentOwnerIsXml = !!owner && typeof owner.contentType === 'string' && owner.contentType !== 'text/html';
      }
      try {
        const result = original.apply(this, args);
        if (debug) {
          console.debug(TAG, `${name} ok in ${Math.round(performance.now() - started)} ms`);
        }
        return result;
      } catch (err) {
        status.failures++;
        status.lastError = String(err && err.message || err);
        console.error(TAG, `${name} failed. Turn on debug logging in the extension's settings and send this log.`, err);
        throw err;
      } finally {
        cwefFragmentOwnerIsXml = false;
      }
    };
  }
})();
