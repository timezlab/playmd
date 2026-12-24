// Computes params-values.json: what params.md shows at three settings (spec 005 SC-008). Plain
// JavaScript, by other formulas than the document's where there are any (the loan is paid off year
// by year), and nothing imported from the packages: a mistake there cannot repeat itself here.
// Run by hand after a change to params.md: node test/fixtures/compute-values.mjs
import { writeFileSync } from "node:fs";

const settings = {
	defaults: { speed: 60, mass: 1200, rate: 0.1, years: 3, year: 2025 },
	higher: { speed: 90, mass: 1200, rate: 0.25, years: 5, year: 2024 },
	lowest: { speed: 0, mass: 500, rate: 0.05, years: 1, year: 2024 },
};

const sales = [
	{ year: 2024, revenue: 120.5 },
	{ year: 2024, revenue: 80 },
	{ year: 2025, revenue: 150.25 },
	{ year: 2025, revenue: 95 },
];

function loan(rate, years) {
	let discounted = 0;
	for (let year = 1; year <= years; year++) discounted += 1 / (1 + rate) ** year;
	const payment = 1000 / discounted;
	const rows = [];
	let owed = 1000;
	for (let year = 1; year <= years; year++) {
		const interest = owed * rate;
		owed = owed + interest - payment;
		rows.push({ year, owed, interest });
	}
	return rows;
}

function valuesAt({ speed, mass, rate, years, year }) {
	const metersPerSecond = (speed * 1000) / 3600;
	let revenue = 0;
	for (const row of sales) if (row.year === year) revenue += row.revenue;
	const curve = [];
	for (let x = 0; x < 50; x++) curve.push(100 / Math.E ** (rate * x));
	return {
		energy: (mass * metersPerSecond * metersPerSecond) / 2000,
		doubled: speed + speed,
		curve,
		loan: loan(rate, years),
		revenue,
	};
}

const result = Object.fromEntries(
	Object.entries(settings).map(([name, setting]) => [name, { setting, ...valuesAt(setting) }]),
);
writeFileSync(
	new URL("params-values.json", import.meta.url),
	`${JSON.stringify(result, null, "\t")}\n`,
);
