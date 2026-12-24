// @vitest-environment jsdom
import { Markdown } from "@playmd/react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { paramsPlugin } from "../../src/react/index.js";
import { control, fixture, move, release } from "./page.js";

// SC-001 without the reload: the README's document.

const plugins = [paramsPlugin()];

describe("the kinetic energy document", () => {
	it("follows the slider, compares with the default, and forgets the comparison back at it", () => {
		const { container } = render(<Markdown plugins={plugins}>{fixture("params.md")}</Markdown>);
		const metric = () => container.querySelector(".playmd-metric")?.textContent;
		const sentence = () => container.querySelector("p")?.textContent;
		expect(metric()).toBe("Kinetic energy 166.7 kJ");
		expect(sentence()).toContain("twice the speed, 120 km/h");

		const speed = control(container, "speed");
		move(speed, "90");
		expect(metric()).toBe("Kinetic energy 375 kJ 166.7 +208.3");
		expect(container.querySelector("del.playmd-baseline")?.textContent).toBe("166.7");
		expect(sentence()).toContain("twice the speed, 180 km/h");
		release(speed);
		expect(metric()).toBe("Kinetic energy 375 kJ 166.7 +208.3");

		move(speed, "60");
		release(speed);
		expect(metric()).toBe("Kinetic energy 166.7 kJ");
		expect(container.querySelector(".playmd-baseline")).toBeNull();
	});
});
