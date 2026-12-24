// Redraws of pictures while a reader moves a slider (research R9, FR-023): one at a time, and each
// picture only for its newest values. An engine that runs on the page's thread would freeze the
// slider if every move started a draw, so after each one the page rests as long as the draw took.

const maxRestMs = 250;

/** Lets one picture draw at a time, in the order they asked, with a rest after each. */
export class DrawTurns {
	readonly #waiting = new Set<() => Promise<void>>();
	/** A draw is running, or the page rests after one. */
	#isBusy = false;

	/** Runs `draw` when its turn comes. One that waits already keeps its place. */
	ask(draw: () => Promise<void>): void {
		this.#waiting.add(draw);
		if (!this.#isBusy) this.#next();
	}

	giveUp(draw: () => Promise<void>): void {
		this.#waiting.delete(draw);
	}

	#next(): void {
		const [draw] = this.#waiting;
		this.#isBusy = draw !== undefined;
		if (!draw) return;
		this.#waiting.delete(draw);
		const started = performance.now();
		void draw().then(() => {
			const restMs = Math.min(performance.now() - started, maxRestMs);
			setTimeout(() => this.#next(), restMs);
		});
	}
}

/** All pictures of a page share its one thread, whatever document they are in. */
const pageTurns = new DrawTurns();

/** The redraws of one picture. */
export class LatestDraw<Request, Result> {
	readonly #draw: (request: Request) => Promise<Result>;
	readonly #show: (result: Result, request: Request) => void;
	readonly #turns: DrawTurns;
	#waiting: { readonly request: Request } | undefined;
	/** The draw whose result may show: none after a newer request, or after `cancel`. */
	#wanted: object | undefined;

	/** `draw` never rejects. */
	constructor(
		draw: (request: Request) => Promise<Result>,
		show: (result: Result, request: Request) => void,
		turns: DrawTurns = pageTurns,
	) {
		this.#draw = draw;
		this.#show = show;
		this.#turns = turns;
	}

	request(request: Request): void {
		this.#wanted = undefined;
		this.#waiting = { request };
		this.#turns.ask(this.#drawWaiting);
	}

	/** Nothing drawn or waiting shows any more. */
	cancel(): void {
		this.#wanted = undefined;
		this.#waiting = undefined;
		this.#turns.giveUp(this.#drawWaiting);
	}

	readonly #drawWaiting = async (): Promise<void> => {
		const waiting = this.#waiting;
		this.#waiting = undefined;
		if (!waiting) return;
		const draw = {};
		this.#wanted = draw;
		const result = await this.#draw(waiting.request);
		if (this.#wanted === draw) this.#show(result, waiting.request);
	};
}
