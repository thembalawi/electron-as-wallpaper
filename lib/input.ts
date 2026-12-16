import type { KeyboardInputEvent, MouseInputEvent, MouseWheelInputEvent } from "electron";

import { isKeypad, keyCodeFor, VK_RETURN } from "./keys";
import type { NativeInput, NativeModifiers } from "./native";

export type ElectronInput = MouseInputEvent | MouseWheelInputEvent | KeyboardInputEvent;

type Modifier = NonNullable<MouseInputEvent["modifiers"]>[number];
type Button = "left" | "middle" | "right";

export interface InputState {
	inside: boolean;
	x: number;
	y: number;
	buttons: Set<Button>;
}

export interface WheelSettings {
	lines: number;
	chars: number;
	page: boolean;
}

export const DEFAULT_WHEEL: WheelSettings = {
	lines: 3,
	chars: 3,
	page: false,
};

const PIXELS_PER_LINE = 100 / 3;
const WHEEL_DELTA = 120;

/**
 * Pixels per notch where the addon reads no wheel settings: measured with Electron 45.7 on X11, the core's units on
 * macOS.
 */
export const NOTCH_PIXELS: Readonly<Record<string, number>> = {
	linux: 120,
	darwin: 100,
};

/**
 * Positive core `deltaY` is away from the user: the vertical sign is kept, the horizontal one flipped, as
 * Electron's wheel event takes them.
 */
export function wheelDeltas(
	coreX: number,
	coreY: number,
	wheel: WheelSettings,
	platform = "win32",
): {
	deltaX: number;
	deltaY: number;
	wheelTicksX: number;
	wheelTicksY: number;
	page: boolean;
} {
	const wheelTicksX = coreX === 0 ? 0 : -coreX / WHEEL_DELTA;
	const wheelTicksY = coreY / WHEEL_DELTA;
	const pixels = (ticks: number, perNotch: number) => {
		const value = Math.round(ticks * perNotch);
		return value === 0 ? 0 : value;
	};
	const notch = NOTCH_PIXELS[platform];
	if (notch !== undefined) {
		return {
			deltaX: pixels(wheelTicksX, notch),
			deltaY: pixels(wheelTicksY, notch),
			wheelTicksX,
			wheelTicksY,
			page: false,
		};
	}
	if (wheel.page && coreY !== 0) {
		return {
			deltaX: 0,
			deltaY: wheelTicksY,
			wheelTicksX: 0,
			wheelTicksY,
			page: true,
		};
	}
	return {
		deltaX: pixels(wheelTicksX, wheel.chars * PIXELS_PER_LINE),
		deltaY: pixels(wheelTicksY, wheel.lines * PIXELS_PER_LINE),
		wheelTicksX,
		wheelTicksY,
		page: false,
	};
}

export function newInputState(): InputState {
	return {
		inside: false,
		x: 0,
		y: 0,
		buttons: new Set(),
	};
}

const BUTTON_MODIFIER: Record<Button, Modifier> = {
	left: "leftbuttondown",
	middle: "middlebuttondown",
	right: "rightbuttondown",
};

function modifierList(modifiers: NativeModifiers, extra: Modifier[] = []): Modifier[] {
	const list: Modifier[] = [];
	if (modifiers.shift) {
		list.push("shift");
	}
	if (modifiers.control) {
		list.push("control");
	}
	if (modifiers.alt) {
		list.push("alt");
	}
	if (modifiers.meta) {
		list.push("meta");
	}
	return list.concat(extra);
}

function buttonModifiers(state: InputState): Modifier[] {
	return [
		...state.buttons,
	].map((button) => BUTTON_MODIFIER[button]);
}

function dip(value: number, scale: number): number {
	return Math.round(value / (scale > 0 ? scale : 1));
}

function isButton(button: string): button is Button {
	return button === "left" || button === "middle" || button === "right";
}

export function toElectronInput(
	input: NativeInput,
	scale: number,
	state: InputState,
	wheel: WheelSettings = DEFAULT_WHEEL,
	platform = "win32",
): ElectronInput[] {
	const out: ElectronInput[] = [];

	const enter = (x: number, y: number, modifiers: Modifier[]) => {
		if (!state.inside) {
			state.inside = true;
			out.push({
				type: "mouseEnter",
				x,
				y,
				modifiers,
			});
		}
		state.x = x;
		state.y = y;
	};

	switch (input.kind) {
		case "mouseMove": {
			const x = dip(input.x, scale);
			const y = dip(input.y, scale);
			const modifiers = modifierList(input.modifiers, buttonModifiers(state));
			enter(x, y, modifiers);
			out.push({
				type: "mouseMove",
				x,
				y,
				modifiers,
			});
			break;
		}
		case "mouseDown":
		case "mouseUp": {
			if (!isButton(input.button)) {
				break;
			}
			const x = dip(input.x, scale);
			const y = dip(input.y, scale);
			enter(x, y, modifierList(input.modifiers, buttonModifiers(state)));
			if (input.kind === "mouseDown") {
				state.buttons.add(input.button);
			} else {
				state.buttons.delete(input.button);
			}
			out.push({
				type: input.kind,
				x,
				y,
				button: input.button,
				clickCount: input.clickCount,
				modifiers: modifierList(input.modifiers, buttonModifiers(state)),
			});
			break;
		}
		case "wheel": {
			const x = dip(input.x, scale);
			const y = dip(input.y, scale);
			const modifiers = modifierList(input.modifiers, buttonModifiers(state));
			enter(x, y, modifiers);
			const { page, ...deltas } = wheelDeltas(input.deltaX, input.deltaY, wheel, platform);
			out.push({
				type: "mouseWheel",
				x,
				y,
				...deltas,
				canScroll: !page,
				modifiers,
			});
			break;
		}
		case "mouseLeave": {
			if (state.inside) {
				out.push({
					type: "mouseLeave",
					x: state.x,
					y: state.y,
					modifiers: [],
				});
			}
			state.inside = false;
			state.buttons.clear();
			break;
		}
		case "key": {
			const extra: Modifier[] = [];
			if (input.repeat) {
				extra.push("isautorepeat");
			}
			if (isKeypad(input.vk)) {
				extra.push("iskeypad");
			}
			const modifiers = modifierList(input.modifiers, extra);
			const keyCode = keyCodeFor(input.vk);
			if (keyCode) {
				out.push({
					type: input.down ? "keyDown" : "keyUp",
					keyCode,
					modifiers,
				});
			}
			if (input.down) {
				let text = input.text;
				if (!text && input.vk === VK_RETURN && !input.modifiers.control && !input.modifiers.alt) {
					text = "\r";
				}
				for (const char of text ?? "") {
					out.push({
						type: "char",
						keyCode: char,
						modifiers,
					});
				}
			}
			break;
		}
	}
	return out;
}
