import { describe, expect, test } from "bun:test";

import { DEFAULT_WHEEL, newInputState, toElectronInput, wheelDeltas } from "../lib/input";
import type { NativeInput, NativeModifiers } from "../lib/native";

const none: NativeModifiers = {
	shift: false,
	control: false,
	alt: false,
	meta: false,
};
const shift: NativeModifiers = {
	...none,
	shift: true,
};

const move = (x: number, y: number, modifiers = none): NativeInput => ({
	kind: "mouseMove",
	x,
	y,
	modifiers,
});
const button = (
	kind: "mouseDown" | "mouseUp",
	b: "left" | "right" | "middle" | "back" | "forward",
	clickCount = 1,
): NativeInput => ({
	kind,
	x: 100,
	y: 50,
	button: b,
	clickCount,
	modifiers: none,
});
const key = (vk: number, down: boolean, text: string | null = null, extra: Partial<NativeInput> = {}) =>
	({
		kind: "key",
		vk,
		scan: 0,
		down,
		repeat: false,
		text,
		modifiers: none,
		...extra,
	}) as NativeInput;

describe("mouse", () => {
	test("the first move enters, later moves only move", () => {
		const state = newInputState();
		expect(toElectronInput(move(10, 20), 1, state)).toEqual([
			{
				type: "mouseEnter",
				x: 10,
				y: 20,
				modifiers: [],
			},
			{
				type: "mouseMove",
				x: 10,
				y: 20,
				modifiers: [],
			},
		]);
		expect(toElectronInput(move(11, 21), 1, state)).toEqual([
			{
				type: "mouseMove",
				x: 11,
				y: 21,
				modifiers: [],
			},
		]);
	});

	test("physical pixels become DIPs by the window's scale", () => {
		const state = newInputState();
		const [, moved] = toElectronInput(move(300, 151), 1.5, state);
		expect(moved).toEqual({
			type: "mouseMove",
			x: 200,
			y: 101,
			modifiers: [],
		});
	});

	test("a scale of zero is treated as 1", () => {
		const [entered] = toElectronInput(move(30, 40), 0, newInputState());
		expect(entered).toMatchObject({
			x: 30,
			y: 40,
		});
	});

	test("clicks carry button, click count and the held-button modifier", () => {
		const state = newInputState();
		toElectronInput(move(100, 50), 1, state);
		expect(toElectronInput(button("mouseDown", "left", 2), 1, state)).toEqual([
			{
				type: "mouseDown",
				x: 100,
				y: 50,
				button: "left",
				clickCount: 2,
				modifiers: [
					"leftbuttondown",
				],
			},
		]);
		expect(toElectronInput(move(120, 60), 1, state)).toEqual([
			{
				type: "mouseMove",
				x: 120,
				y: 60,
				modifiers: [
					"leftbuttondown",
				],
			},
		]);
		expect(toElectronInput(button("mouseUp", "left", 2), 1, state)).toEqual([
			{
				type: "mouseUp",
				x: 100,
				y: 50,
				button: "left",
				clickCount: 2,
				modifiers: [],
			},
		]);
	});

	test("a click after a leave enters first", () => {
		const state = newInputState();
		expect(toElectronInput(button("mouseDown", "right"), 1, state).map((e) => e.type)).toEqual([
			"mouseEnter",
			"mouseDown",
		]);
	});

	test("back and forward buttons have no Electron event", () => {
		const state = newInputState();
		expect(toElectronInput(button("mouseDown", "back"), 1, state)).toEqual([]);
		expect(toElectronInput(button("mouseUp", "forward"), 1, state)).toEqual([]);
		expect(state.inside).toBe(false);
	});

	test("wheel keeps Chromium's signs: vertical as Windows, horizontal flipped", () => {
		const state = newInputState();
		toElectronInput(move(5, 5), 1, state);
		expect(
			toElectronInput(
				{
					kind: "wheel",
					x: 5,
					y: 5,
					deltaX: 0,
					deltaY: -120,
					modifiers: none,
				},
				1,
				state,
			),
		).toEqual([
			{
				type: "mouseWheel",
				x: 5,
				y: 5,
				deltaX: 0,
				deltaY: -100,
				wheelTicksX: 0,
				wheelTicksY: -1,
				canScroll: true,
				modifiers: [],
			},
		]);
		const [tilt] = toElectronInput(
			{
				kind: "wheel",
				x: 5,
				y: 5,
				deltaX: 120,
				deltaY: 0,
				modifiers: none,
			},
			1,
			state,
			{
				lines: 3,
				chars: 1,
				page: false,
			},
		);
		expect(tilt).toMatchObject({
			deltaX: -33,
			wheelTicksX: -1,
			deltaY: 0,
		});
	});

	test("wheel scrolls the user's lines per notch at 100/3 px a line", () => {
		expect(
			wheelDeltas(0, 120, {
				lines: 5,
				chars: 3,
				page: false,
			}),
		).toEqual({
			deltaX: 0,
			deltaY: 167,
			wheelTicksX: 0,
			wheelTicksY: 1,
			page: false,
		});
		expect(wheelDeltas(0, -60, DEFAULT_WHEEL)).toMatchObject({
			deltaY: -50,
			wheelTicksY: -0.5,
		});
		expect(
			wheelDeltas(0, 120, {
				lines: 0,
				chars: 0,
				page: false,
			}),
		).toMatchObject({
			deltaY: 0,
			deltaX: 0,
		});
		expect(
			wheelDeltas(-240, 0, {
				lines: 3,
				chars: 3,
				page: false,
			}),
		).toMatchObject({
			deltaX: 200,
		});
	});

	test("on Linux a notch scrolls 120 px with the same signs as Windows", () => {
		const page = {
			lines: 3,
			chars: 3,
			page: true,
		};
		expect(wheelDeltas(0, -120, page, "linux")).toEqual({
			deltaX: 0,
			deltaY: -120,
			wheelTicksX: 0,
			wheelTicksY: -1,
			page: false,
		});
		expect(wheelDeltas(0, 120, DEFAULT_WHEEL, "linux")).toMatchObject({
			deltaY: 120,
			wheelTicksY: 1,
		});
		expect(wheelDeltas(120, 0, DEFAULT_WHEEL, "linux")).toMatchObject({
			deltaX: -120,
			wheelTicksX: -1,
		});
		const [, wheel] = toElectronInput(
			{
				kind: "wheel",
				x: 10,
				y: 10,
				deltaX: 0,
				deltaY: -240,
				modifiers: none,
			},
			1,
			newInputState(),
			DEFAULT_WHEEL,
			"linux",
		);
		expect(wheel).toMatchObject({
			type: "mouseWheel",
			deltaY: -240,
			wheelTicksY: -2,
			canScroll: true,
		});
	});

	test("on macOS 120 units scroll 100 px, a trackpad point about a pixel", () => {
		expect(wheelDeltas(0, -120, DEFAULT_WHEEL, "darwin")).toMatchObject({
			deltaY: -100,
			wheelTicksY: -1,
			page: false,
		});
		// The core sends a 50-point trackpad pan as 60 units.
		expect(wheelDeltas(60, 60, DEFAULT_WHEEL, "darwin")).toMatchObject({
			deltaX: -50,
			deltaY: 50,
		});
		expect(
			wheelDeltas(
				0,
				120,
				{
					lines: 3,
					chars: 3,
					page: true,
				},
				"darwin",
			).page,
		).toBe(false);
	});

	test("one screen per notch scrolls by pages", () => {
		const wheel = {
			lines: 3,
			chars: 3,
			page: true,
		};
		expect(wheelDeltas(0, -120, wheel)).toEqual({
			deltaX: 0,
			deltaY: -1,
			wheelTicksX: 0,
			wheelTicksY: -1,
			page: true,
		});
		const [event] = toElectronInput(
			{
				kind: "wheel",
				x: 1,
				y: 1,
				deltaX: 0,
				deltaY: 240,
				modifiers: none,
			},
			1,
			newInputState(),
			wheel,
		).slice(1);
		expect(event).toMatchObject({
			type: "mouseWheel",
			deltaY: 2,
			canScroll: false,
		});
		expect(wheelDeltas(120, 0, wheel)).toMatchObject({
			deltaX: -100,
			page: false,
		});
	});

	test("leave sends mouseLeave once at the last position and clears held buttons", () => {
		const state = newInputState();
		toElectronInput(move(40, 30), 2, state);
		toElectronInput(button("mouseDown", "left"), 2, state);
		expect(
			toElectronInput(
				{
					kind: "mouseLeave",
				},
				2,
				state,
			),
		).toEqual([
			{
				type: "mouseLeave",
				x: 50,
				y: 25,
				modifiers: [],
			},
		]);
		expect(state.buttons.size).toBe(0);
		expect(
			toElectronInput(
				{
					kind: "mouseLeave",
				},
				2,
				state,
			),
		).toEqual([]);
		expect(toElectronInput(move(1, 1), 1, state)[0]?.type).toBe("mouseEnter");
	});

	test("modifier keys held during mouse events", () => {
		const [entered] = toElectronInput(
			move(1, 1, {
				shift: true,
				control: true,
				alt: true,
				meta: true,
			}),
			1,
			newInputState(),
		);
		expect(entered?.modifiers).toEqual([
			"shift",
			"control",
			"alt",
			"meta",
		]);
	});
});

describe("keyboard", () => {
	test("a typing key sends keyDown, then char with the text", () => {
		expect(toElectronInput(key(0x41, true, "a"), 1, newInputState())).toEqual([
			{
				type: "keyDown",
				keyCode: "A",
				modifiers: [],
			},
			{
				type: "char",
				keyCode: "a",
				modifiers: [],
			},
		]);
		expect(toElectronInput(key(0x41, false), 1, newInputState())).toEqual([
			{
				type: "keyUp",
				keyCode: "A",
				modifiers: [],
			},
		]);
	});

	test("shifted text keeps the shift modifier", () => {
		expect(
			toElectronInput(
				key(0x31, true, "!", {
					modifiers: shift,
				}),
				1,
				newInputState(),
			),
		).toEqual([
			{
				type: "keyDown",
				keyCode: "1",
				modifiers: [
					"shift",
				],
			},
			{
				type: "char",
				keyCode: "!",
				modifiers: [
					"shift",
				],
			},
		]);
	});

	test("text the key name cannot carry still arrives as char events", () => {
		const out = toElectronInput(key(0xe5, true, "é"), 1, newInputState());
		expect(out).toEqual([
			{
				type: "char",
				keyCode: "é",
				modifiers: [],
			},
		]);
		const two = toElectronInput(key(0xde, true, "´e"), 1, newInputState());
		expect(
			two
				.filter((e) => e.type === "char")
				.map(
					(e) =>
						(
							e as {
								keyCode: string;
							}
						).keyCode,
				),
		).toEqual([
			"´",
			"e",
		]);
	});

	test("auto-repeat and keypad flags", () => {
		expect(
			toElectronInput(
				key(0x41, true, "a", {
					repeat: true,
				}),
				1,
				newInputState(),
			)[0],
		).toEqual({
			type: "keyDown",
			keyCode: "A",
			modifiers: [
				"isautorepeat",
			],
		});
		expect(toElectronInput(key(0x61, true, "1"), 1, newInputState())[0]).toEqual({
			type: "keyDown",
			keyCode: "num1",
			modifiers: [
				"iskeypad",
			],
		});
	});

	test("Enter types a carriage return, unless Control or Alt is held", () => {
		expect(toElectronInput(key(0x0d, true), 1, newInputState())).toEqual([
			{
				type: "keyDown",
				keyCode: "Return",
				modifiers: [],
			},
			{
				type: "char",
				keyCode: "\r",
				modifiers: [],
			},
		]);
		const control = {
			...none,
			control: true,
		};
		expect(
			toElectronInput(
				key(0x0d, true, null, {
					modifiers: control,
				}),
				1,
				newInputState(),
			),
		).toEqual([
			{
				type: "keyDown",
				keyCode: "Return",
				modifiers: [
					"control",
				],
			},
		]);
		expect(toElectronInput(key(0x0d, false), 1, newInputState())).toEqual([
			{
				type: "keyUp",
				keyCode: "Return",
				modifiers: [],
			},
		]);
	});

	test("keys without text send no char", () => {
		expect(toElectronInput(key(0x25, true), 1, newInputState())).toEqual([
			{
				type: "keyDown",
				keyCode: "Left",
				modifiers: [],
			},
		]);
	});
});
