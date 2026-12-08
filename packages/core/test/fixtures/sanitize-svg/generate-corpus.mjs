// Regenerates corpus/*.svg: realistic SVG from Graphviz, D2 and ECharts, the three
// engines whose output the sanitizer (ADR 0009) must accept without losing the drawing.
// Run: node generate-corpus.mjs <output dir> <folder that has the engines in node_modules>
// Engine versions of the stored corpus are in README.md. A new version may change a file;
// review the diff, because what the sanitizer drops from each file is compared in a test.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const [out, enginesDir] = process.argv.slice(2);
if (!out || !enginesDir) throw new Error("usage: node generate-corpus.mjs <output dir> <engines dir>");
const req = createRequire(join(enginesDir, "package.json"));
const save = (name, svg) => { writeFileSync(`${out}/${name}.svg`, svg); console.log(name.padEnd(28), String(svg.length).padStart(8), "bytes"); };

const Viz = await import(req.resolve("@viz-js/viz")); const viz = await Viz.instance();
const dot = {
  "gv-flow": 'digraph G { rankdir=LR; node [shape=box, style="rounded,filled", fillcolor="#e8f0fe"]; a -> b -> c; b -> d [label="edge & <label>"]; }',
  "gv-cluster": 'digraph G { subgraph cluster_0 { label="group A"; style=filled; color=lightgrey; a0 -> a1 -> a2; } subgraph cluster_1 { label="group B"; b0 -> b1; } a1 -> b0; start [shape=Mdiamond]; start -> a0; }',
  "gv-record": 'digraph G { node [shape=record]; s [label="{ name | <p> age | city }"]; t [label="x | { y | z }"]; s:p -> t; }',
  "gv-html": 'digraph G { n [shape=none, label=<<table border="0" cellborder="1"><tr><td bgcolor="yellow">a</td><td><b>b</b></td></tr></table>>]; }',
  "gv-url": 'digraph G { a [URL="https://example.com/x", tooltip="tip"]; a -> b }',
};
for (const [k, v] of Object.entries(dot)) save(k, viz.renderString(v, { format: "svg" }));

const d2mod = await import(req.resolve("@d2lang/d2")); const D2 = d2mod.D2 ?? d2mod.default?.D2 ?? d2mod.default; const d2 = new D2();
const d2src = {
  "d2-basic": "a -> b: hello\nb -> c",
  "d2-shapes": "x: {shape: circle}\ny: {shape: cylinder}\nz: {shape: person}\nx -> y -> z",
  "d2-seq": "shape: sequence_diagram\nalice -> bob: hi\nbob -> alice: ok",
  "d2-sql": "t: {shape: sql_table\n id: int {constraint: primary_key}\n name: varchar}",
  "d2-class": "c: {shape: class\n +name: string\n +run(): void}",
  "d2-style": 'a: {style: {fill: "#fde"; stroke: red; stroke-width: 3; shadow: true; 3d: true; opacity: 0.8}}\na -> b: {style.animated: true}',
  "d2-md": "n: |md\n # Title\n * item **bold** `code`\n|",
  "d2-link": 'a: hi {link: "https://example.com"}\na -> b',
  "d2-icon": 'a: {icon: "https://icons.terrastruct.com/essentials%2F092-graph%20bar.svg"}',
  "d2-container": "outer: {inner1 -> inner2}\nouter.inner2 -> out2",
};
for (const [k, v] of Object.entries(d2src)) {
  try { const c = await d2.compile(v); save(k, await d2.render(c.diagram, c.renderOptions)); } catch (e) { console.log(k.padEnd(28), "compile/render failed:", String(e.message).slice(0, 80)); }
}
{ const c = await d2.compile(d2src["d2-basic"]); save("d2-dark-sketch", await d2.render(c.diagram, { ...c.renderOptions, themeID: 0, darkThemeID: 200, sketch: true })); }
d2.dispose?.();

const echarts = await import(req.resolve("echarts"));
const charts = {
  "ec-bar": { title: { text: "Sales" }, legend: {}, xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: {}, series: [{ type: "bar", data: [3, 5, 2], itemStyle: { shadowBlur: 6 } }] },
  "ec-line": { xAxis: { type: "category", data: ["a", "b", "c", "d"] }, yAxis: {}, series: [{ type: "line", smooth: true, areaStyle: {}, data: [3, 5, 2, 6] }] },
  "ec-pie": { series: [{ type: "pie", radius: "60%", label: { formatter: "{b}: {d}%" }, data: [{ value: 3, name: "x" }, { value: 5, name: "y<b>" }] }] },
  "ec-gradient": { xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", data: [3, 5], itemStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "#f00" }, { offset: 1, color: "#00f" }] } } }] },
};
for (const [k, o] of Object.entries(charts)) {
  const c = echarts.init(null, null, { renderer: "svg", ssr: true, width: 480, height: 300 }); c.setOption({ animation: false, ...o }); save(k, c.renderToSVGString()); c.dispose();
}
