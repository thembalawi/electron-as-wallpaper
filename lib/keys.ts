// Punctuation maps to its unshifted character: Electron adds Shift itself for characters like `!`.

const NAMED: ReadonlyMap<number, string> = new Map([
	[0x08, "Backspace"],
	[0x09, "Tab"],
	[0x0d, "Return"],
	[0x10, "Shift"],
	[0x11, "Control"],
	[0x12, "Alt"],
	[0x14, "Capslock"],
	[0x1b, "Escape"],
	[0x20, "Space"],
	[0x21, "PageUp"],
	[0x22, "PageDown"],
	[0x23, "End"],
	[0x24, "Home"],
	[0x25, "Left"],
	[0x26, "Up"],
	[0x27, "Right"],
	[0x28, "Down"],
	[0x2c, "PrintScreen"],
	[0x2d, "Insert"],
	[0x2e, "Delete"],
	[0x5b, "Meta"],
	[0x5c, "Meta"],
	[0x6a, "nummult"],
	[0x6b, "numadd"],
	[0x6d, "numsub"],
	[0x6e, "numdec"],
	[0x6f, "numdiv"],
	[0x90, "Numlock"],
	[0x91, "Scrolllock"],
	[0xa0, "Shift"],
	[0xa1, "Shift"],
	[0xa2, "Control"],
	[0xa3, "Control"],
	[0xa4, "Alt"],
	[0xa5, "Alt"],
	[0xad, "VolumeMute"],
	[0xae, "VolumeDown"],
	[0xaf, "VolumeUp"],
	[0xb0, "MediaNextTrack"],
	[0xb1, "MediaPreviousTrack"],
	[0xb2, "MediaStop"],
	[0xb3, "MediaPlayPause"],
	[0xba, ";"],
	[0xbb, "="],
	[0xbc, ","],
	[0xbd, "-"],
	[0xbe, "."],
	[0xbf, "/"],
	[0xc0, "`"],
	[0xdb, "["],
	[0xdc, "\\"],
	[0xdd, "]"],
	[0xde, "'"],
]);

export function keyCodeFor(vk: number): string | null {
	const named = NAMED.get(vk);
	if (named) {
		return named;
	}
	if ((vk >= 0x30 && vk <= 0x39) || (vk >= 0x41 && vk <= 0x5a)) {
		return String.fromCharCode(vk);
	}
	if (vk >= 0x60 && vk <= 0x69) {
		return `num${vk - 0x60}`;
	}
	if (vk >= 0x70 && vk <= 0x87) {
		return `F${vk - 0x6f}`;
	}
	return null;
}

export function isKeypad(vk: number): boolean {
	return vk >= 0x60 && vk <= 0x6f && vk !== 0x6c;
}

export const VK_RETURN = 0x0d;
