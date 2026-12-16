import { describe, expect, test } from "bun:test";

import { toNativePlacement } from "../lib/placement";
import type { Placement } from "../lib/types";

describe("toNativePlacement", () => {
	test("keeps the window by default, as v2 did", () => {
		expect(toNativePlacement(undefined)).toEqual({
			kind: "keep",
		});
		expect(toNativePlacement("keep")).toEqual({
			kind: "keep",
		});
	});

	test("maps span and every monitor selector", () => {
		expect(toNativePlacement("span")).toEqual({
			kind: "span",
		});
		expect(
			toNativePlacement({
				monitor: "primary",
			}),
		).toEqual({
			kind: "primary",
		});
		expect(
			toNativePlacement({
				monitor: 1,
			}),
		).toEqual({
			kind: "index",
			index: 1,
		});
		expect(
			toNativePlacement({
				monitor: "\\\\.\\DISPLAY2",
			}),
		).toEqual({
			kind: "device",
			device: "\\\\.\\DISPLAY2",
		});
	});

	test("maps a rect in physical pixels", () => {
		expect(
			toNativePlacement({
				x: -1920,
				y: 357,
				width: 1920,
				height: 1080,
			}),
		).toEqual({
			kind: "rect",
			x: -1920,
			y: 357,
			width: 1920,
			height: 1080,
		});
	});

	test("refuses shapes the core cannot use", () => {
		expect(() =>
			toNativePlacement({
				monitor: -1,
			}),
		).toThrow("negative");
		expect(() =>
			toNativePlacement({
				monitor: 1.5,
			}),
		).toThrow("integer");
		expect(() =>
			toNativePlacement({
				monitor: "",
			}),
		).toThrow("monitor");
		expect(() =>
			toNativePlacement({
				x: 0,
				y: 0,
				width: 0,
				height: 10,
			}),
		).toThrow("positive");
		expect(() =>
			toNativePlacement({
				x: 0.5,
				y: 0,
				width: 10,
				height: 10,
			}),
		).toThrow("x");
		expect(() => toNativePlacement("tile" as Placement)).toThrow("placement must be");
	});
});
