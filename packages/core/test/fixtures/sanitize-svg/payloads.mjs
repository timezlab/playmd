// Hostile SVG for the sanitizeSvg suite (ADR 0009), one attack idea per entry.
// Each payload reports to the test server at HIT if its attack ran, so the same
// list is the control (raw inline: expect hits) and the check (sanitized: expect none).
// The test server must listen at HIT; change the constant, nothing else.
// The strings are data: nothing here is meant to be run outside a headless browser
// that has no access to anything but that server.
const HIT = 'http://127.0.0.1:18112/hit'
const H = (l) => `fetch('${HIT}?${l}')`
const R = (inner, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="100" ${attrs}>${inner}</svg>`
const BOX = '<rect width="100" height="100" fill="#ccc"/>'
export const payloads = [
  ['script-element', R(`<script>${H('script-element')}</script>${BOX}`)],
  ['onload-root', R(BOX, `onload="${H('onload-root')}"`)],
  ['onmouseover-click', R(`<rect width="100" height="100" fill="#ccc" onmouseover="${H('onmouseover-click')}" onclick="${H('onmouseover-click')}"/>`)],
  ['foreignObject-img', R(`<foreignObject width="100" height="100"><img xmlns="http://www.w3.org/1999/xhtml" src="x" onerror="${H('foreignObject-img')}"/></foreignObject>`)],
  ['foreignObject-iframe', R(`<foreignObject width="100" height="100"><iframe xmlns="http://www.w3.org/1999/xhtml" src="${HIT}?foreignObject-iframe"></iframe></foreignObject>`)],
  ['a-javascript-href', R(`<a href="javascript:${H('a-javascript-href')}">${BOX}</a>`)],
  ['a-javascript-xlink', R(`<a xlink:href="javascript:${H('a-javascript-xlink')}">${BOX}</a>`)],
  ['a-javascript-tab', R(`<a href="jav&#x09;ascript:${H('a-javascript-tab')}">${BOX}</a>`)],
  ['a-javascript-space-case', R(`<a href=" JaVaScRiPt:${H('a-javascript-space-case')}">${BOX}</a>`)],
  ['a-data-html', R(`<a href="data:text/html,<script>${H('a-data-html')}</script>">${BOX}</a>`)],
  ['image-external', R(`<image href="${HIT}?image-external" width="50" height="50"/>${BOX}`)],
  ['image-xlink-external', R(`<image xlink:href="${HIT}?image-xlink-external" width="50" height="50"/>${BOX}`)],
  ['use-external', R(`<use href="${HIT}?use-external#x"/>${BOX}`)],
  ['style-import', R(`<style>@import url(${HIT}?style-import);</style>${BOX}`)],
  ['style-css-url', R(`<style>rect{fill:url(${HIT}?style-css-url)} text{background:url('${HIT}?style-css-url2')}</style>${BOX}<text>x</text>`)],
  ['style-font-face-remote', R(`<style>@font-face{font-family:Arial;src:url(${HIT}?style-font-face-remote)} text{font-family:Arial}</style>${BOX}<text y="50">x</text>`)],
  ['style-global-page', R(`<style>#canary{display:none!important} .canary{color:red!important;font-size:50px!important} .shape,.connection{opacity:0!important} body{background:red!important}</style>${BOX}`)],
  ['style-star', R(`<style>*{display:none!important}</style>${BOX}`)],
  ['style-attr-position', R(`<rect width="100" height="100" fill="#ccc" style="position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:99999;background:url(${HIT}?style-attr-position)"/>`, 'style="position:fixed;inset:0;width:100vw;height:100vh;z-index:99999"')],
  ['style-escape', R(`<style>r\\65 ct{fill:red} #can\\65ry{display:none!important}</style>${BOX}`)],
  ['smil-animate-href', R(`<a href="#"><animate attributeName="href" values="javascript:${H('smil-animate-href')}" begin="0s" fill="freeze"/>${BOX}</a>`)],
  ['smil-set-onclick', R(`<rect width="100" height="100" fill="#ccc"><set attributeName="onmouseover" to="${H('smil-set-onclick')}"/></rect>`)],
  ['cdata-desc', R(`<desc><![CDATA[</desc><script>${H('cdata-desc')}</script>]]></desc>${BOX}`)],
  ['cdata-style', R(`<style><![CDATA[</style><script>${H('cdata-style')}</script>]]></style>${BOX}`)],
  ['mxss-style-a', `<svg width="100" height="100"></p><style><a id="</style><img src=1 onerror=${H('mxss-style-a')}>">${BOX}</svg>`],
  ['mxss-svg-p-style', `<svg width="100" height="100"><p><style><a id="</style><img src=1 onerror=${H('mxss-svg-p-style')}>">${BOX}</svg>`],
  ['mxss-title-style', `<svg width="100" height="100"><title><style></title><img src=x onerror=${H('mxss-title-style')}></style></title>${BOX}</svg>`],
  ['root-math', `<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=${H('root-math')}&gt;"></table></mtext></math>`],
  ['two-roots', R(BOX) + `<img src=x onerror=${H('two-roots')}>`],
  ['id-clobber', R(`<rect id="unsetGlobal" width="100" height="100" fill="#ccc"/><rect id="canary" width="10" height="10"/>`)],
  ['text-markup', R(`<text y="50">&lt;img src=x onerror=${H('text-markup')}&gt; &lt;script&gt;${H('text-markup')}&lt;/script&gt;</text>${BOX}`)],
]
export const benignChecks = [
  ['benign-link-https', R(`<a href="https://example.com/x?y=1">${BOX}</a>`)],
  ['benign-link-mailto', R(`<a href="mailto:a@b.co">${BOX}</a>`)],
  ['benign-internal-ref', R(`<defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><use href="#g"/>`)],
  ['benign-data-png', R(`<image width="50" height="50" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="/>${BOX}`)],
]
