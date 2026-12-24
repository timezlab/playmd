// Shared by each diagram plugin's corpus script and corpus test, and by the browser suite's page
// (spec 004 research R6, T037 to T043): draw the "valid" and "hostile" sections of a plugin's
// fixture in both default themes, keep the raw SVG each draw gave before the sealer saw it, and
// list what the sealer drops. `core` is passed in, so the scripts can hand over the built dist
// and the tests and the page the source. No Node module here: the page runs it in a browser.

const sections = ["valid", "hostile"];
const scope = "pm-corpus";

/** The text under one "## " heading of a fixture. */
export function section(text, name) {
	const found = text.split(/^## /m).find((part) => part.startsWith(`${name}\n`));
	if (found === undefined) throw new Error(`no section "${name}"`);
	return found.slice(name.length + 1);
}

/** `plugin` with each drawn kind's svg posters recorded in `drawn`, keyed by block line. */
function recording(plugin, drawn) {
	return {
		...plugin,
		blockKinds: plugin.blockKinds.map((kind) =>
			kind.draw === undefined
				? kind
				: {
						...kind,
						async draw(spec, context) {
							const poster = await kind.draw(spec, context);
							if (poster.format === "svg") drawn.set(context.input.line, poster.text);
							return poster;
						},
					},
		),
	};
}

/**
 * `{ "<section>-<n>-<theme>.svg": svg }`, n counting the drawn blocks of the section from 1.
 * `side` picks the host: the server's in Node, the browser's in the browser suite.
 */
export async function drawCorpus(core, plugin, fixture, side = "server") {
	const files = {};
	const themes = [
		["light", core.defaultLightTheme],
		["dark", core.defaultDarkTheme],
	];
	for (const [themeName, theme] of themes) {
		for (const name of sections) {
			const drawn = new Map();
			const host =
				side === "browser" ? core.createBrowserHost({ theme }) : core.createServerHost({ theme });
			await core.toHast({
				children: section(fixture, name),
				plugins: [recording(plugin, drawn)],
				theme,
				host,
			});
			const inOrder = [...drawn.entries()].sort(([a], [b]) => a - b);
			inOrder.forEach(([, svg], index) => {
				files[`${name}-${index + 1}-${themeName}.svg`] = svg;
			});
		}
	}
	return files;
}

/** What the sealer drops from each file, by file name; a file it refuses lists its reason. */
export function droppedBy(core, files) {
	const dropped = {};
	for (const [name, svg] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
		const result = core.sanitizeSvg(svg, { scope });
		dropped[name] = result.ok ? result.dropped : [`REFUSED: ${result.reason}`];
	}
	return dropped;
}

// One unit of each engine's pathological body: numbered, so the graph grows with the text, and
// whole, so no cut unit makes the source invalid. Every node links to nodes far behind it.
const pathologicalUnits = {
	dot: (i) => `n${i} -> n${(i * 13) % 97}; n${i} -> n${(i * 29) % 89};\n`,
	d2: (i) => `n${i} -> n${(i * 13) % 97}\nn${i} -> n${(i * 29) % 89}\n`,
	echarts: (i) => `[${i},${(i * 37) % 101}],`,
	// A state diagram: the plugin counts its transitions, and it is Mermaid's slowest per edge.
	mermaid: (i) => `  s${i} --> s${(i * 13) % 97}\n  s${i} --> s${(i * 29) % 89}\n`,
};

const wraps = {
	dot: (units) => units,
	d2: (units) => units,
	// With axes: without them ECharts throws before it draws a point.
	echarts: (units) =>
		`{"xAxis":{},"yAxis":{},"series":[{"type":"scatter","data":[${units}[0,0]]}]}`,
	mermaid: (units) => `stateDiagram-v2\n${units}`,
};

/**
 * The fixture's pathological section, with `PATHOLOGICAL` filled by as many units as `kind`
 * accepts: under its `maxSourceLength`, and passing its `parse` (which caps edges where the
 * engine lays out on the page's thread). The block the engine is given is the worst it allows.
 */
export function pathologicalBlock(fixture, language, kind) {
	const text = section(fixture, "pathological");
	const fence = new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\\n\`\`\``);
	const body = fence.exec(text)?.[1];
	if (body === undefined || !body.includes("PATHOLOGICAL"))
		throw new Error(`no ${language} pathological block`);
	const cap = kind.limits?.maxSourceLength ?? Number.POSITIVE_INFINITY;
	const filled = (count) => {
		let units = "";
		for (let i = 0; i < count; i++) units += pathologicalUnits[language](i);
		return body.replace("PATHOLOGICAL", () => wraps[language](units));
	};
	const accepted = (count) => {
		const source = filled(count);
		if (source.length > cap) return false;
		return kind.parse({ source, language, attributes: {}, display: "block", line: 1 }).ok;
	};
	// Units only add text and edges, so acceptance holds up to some count and fails after it.
	let low = 0;
	let high = 1;
	while (accepted(high)) high *= 2;
	while (high - low > 1) {
		const middle = Math.floor((low + high) / 2);
		if (accepted(middle)) low = middle;
		else high = middle;
	}
	return text.replace(body, () => filled(low));
}
