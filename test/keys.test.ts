import { describe, expect, test } from "bun:test";

import { isKeypad, keyCodeFor } from "../lib/keys";

describe("keyCodeFor", () => {
	test("letters and digits use their character", () => {
		expect(keyCodeFor(0x41)).toBe("A");
		expect(keyCodeFor(0x5a)).toBe("Z");
		expect(keyCodeFor(0x30)).toBe("0");
		expect(keyCodeFor(0x39)).toBe("9");
	});

	test("named keys use Electron's accelerator names", () => {
		expect(keyCodeFor(0x0d)).toBe("Return");
		expect(keyCodeFor(0x08)).toBe("Backspace");
		expect(keyCodeFor(0x09)).toBe("Tab");
		expect(keyCodeFor(0x1b)).toBe("Escape");
		expect(keyCodeFor(0x20)).toBe("Space");
		expect(keyCodeFor(0x25)).toBe("Left");
		expect(keyCodeFor(0x28)).toBe("Down");
		expect(keyCodeFor(0x2e)).toBe("Delete");
		expect(keyCodeFor(0xa0)).toBe("Shift");
		expect(keyCodeFor(0xa3)).toBe("Control");
		expect(keyCodeFor(0x12)).toBe("Alt");
		expect(keyCodeFor(0x5b)).toBe("Meta");
		expect(keyCodeFor(0xb3)).toBe("MediaPlayPause");
	});

	test("function and number pad keys", () => {
		expect(keyCodeFor(0x70)).toBe("F1");
		expect(keyCodeFor(0x87)).toBe("F24");
		expect(keyCodeFor(0x60)).toBe("num0");
		expect(keyCodeFor(0x69)).toBe("num9");
		expect(keyCodeFor(0x6b)).toBe("numadd");
		expect(keyCodeFor(0x6e)).toBe("numdec");
	});

	test("punctuation is unshifted, so Shift comes only from modifiers", () => {
		expect(keyCodeFor(0xba)).toBe(";");
		expect(keyCodeFor(0xbb)).toBe("=");
		expect(keyCodeFor(0xbd)).toBe("-");
		expect(keyCodeFor(0xc0)).toBe("`");
		expect(keyCodeFor(0xde)).toBe("'");
		expect(keyCodeFor(0xdc)).toBe("\\");
	});

	test("keys Electron cannot name return null", () => {
		expect(keyCodeFor(0x13)).toBeNull();
		expect(keyCodeFor(0xe5)).toBeNull();
		expect(keyCodeFor(0)).toBeNull();
	});

	test("the number pad is flagged as keypad", () => {
		expect(isKeypad(0x60)).toBe(true);
		expect(isKeypad(0x6f)).toBe(true);
		expect(isKeypad(0x6c)).toBe(false);
		expect(isKeypad(0x41)).toBe(false);
	});
});
