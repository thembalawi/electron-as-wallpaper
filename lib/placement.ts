import type { NativePlacement } from "./native";
import type { Placement } from "./types";

function integer(value: unknown, field: string): number {
	if (typeof value !== "number" || !Number.isInteger(value)) {
		throw new TypeError(`electron-as-wallpaper: placement ${field} must be an integer`);
	}
	return value;
}

export function toNativePlacement(placement: Placement | undefined): NativePlacement {
	if (placement === undefined || placement === "keep") {
		return {
			kind: "keep",
		};
	}
	if (placement === "span") {
		return {
			kind: "span",
		};
	}
	if (typeof placement === "object" && placement !== null) {
		if ("monitor" in placement) {
			const monitor = placement.monitor;
			if (monitor === "primary") {
				return {
					kind: "primary",
				};
			}
			if (typeof monitor === "number") {
				const index = integer(monitor, "monitor");
				if (index < 0) {
					throw new TypeError("electron-as-wallpaper: placement monitor index must not be negative");
				}
				return {
					kind: "index",
					index,
				};
			}
			if (typeof monitor === "string" && monitor.length > 0) {
				return {
					kind: "device",
					device: monitor,
				};
			}
			throw new TypeError('electron-as-wallpaper: placement monitor must be an index, a device name or "primary"');
		}
		if ("width" in placement) {
			const width = integer(placement.width, "width");
			const height = integer(placement.height, "height");
			if (width <= 0 || height <= 0) {
				throw new TypeError("electron-as-wallpaper: placement width and height must be positive");
			}
			return {
				kind: "rect",
				x: integer(placement.x, "x"),
				y: integer(placement.y, "y"),
				width,
				height,
			};
		}
	}
	throw new TypeError(
		'electron-as-wallpaper: placement must be "keep", "span", { monitor } or { x, y, width, height }',
	);
}
