import { describe, expect, test } from "bun:test";

import { handleBuffer, hwndKey } from "../../lib/native";

describe("hwndKey", () => {
	test("reads the full 64-bit handle, not only the low 32 bits", () => {
		const buffer = Buffer.alloc(8);
		buffer.writeBigInt64LE(0x1_0000_0010n);
		expect(hwndKey(buffer)).toBe("4294967312");
	});

	test("matches the addon's signed decimal text", () => {
		const buffer = Buffer.alloc(8);
		buffer.writeBigInt64LE(131844n);
		expect(hwndKey(buffer)).toBe("131844");
		buffer.writeBigInt64LE(-2n);
		expect(hwndKey(buffer)).toBe("-2");
	});

	test("reads a 4-byte X11 window ID unsigned, as the addon does", () => {
		const buffer = Buffer.alloc(4);
		buffer.writeUInt32LE(0xa0_00_02);
		expect(hwndKey(buffer)).toBe("10485762");
		buffer.writeUInt32LE(0xff_ff_ff_fe);
		expect(hwndKey(buffer)).toBe("4294967294");
		expect(() => hwndKey(Buffer.alloc(2))).toThrow("invalid window handle");
	});
});

describe("handleBuffer", () => {
	test("lays out a handle as Electron does on each system", () => {
		expect(handleBuffer("10485762", "linux")).toEqual(Buffer.from([0x02, 0x00, 0xa0, 0x00]));
		expect(handleBuffer("131844", "win32").length).toBe(8);
		expect(handleBuffer("131844", "darwin").length).toBe(8);
	});

	test("is the inverse of hwndKey", () => {
		for (const [key, platform] of [
			["10485762", "linux"],
			["4294967294", "linux"],
			["4294967312", "win32"],
			["-2", "win32"],
			["105553116266496", "darwin"],
		] as const) {
			expect(hwndKey(handleBuffer(key, platform))).toBe(key);
		}
	});
});
