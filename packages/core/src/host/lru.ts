/** A small least-recently-used map: reading an entry makes it the newest. */
export class Lru<Key, Value> {
	readonly #entries = new Map<Key, Value>();
	readonly #capacity: number;

	constructor(capacity: number) {
		this.#capacity = Math.max(1, Math.floor(capacity));
	}

	get(key: Key): Value | undefined {
		const value = this.#entries.get(key);
		if (value === undefined) return undefined;
		this.#entries.delete(key);
		this.#entries.set(key, value);
		return value;
	}

	set(key: Key, value: Value): void {
		this.#entries.delete(key);
		this.#entries.set(key, value);
		while (this.#entries.size > this.#capacity) {
			const oldest = this.#entries.keys().next();
			if (oldest.done) break;
			this.#entries.delete(oldest.value);
		}
	}

	delete(key: Key): void {
		this.#entries.delete(key);
	}

	get size(): number {
		return this.#entries.size;
	}
}
